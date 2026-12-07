use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::http::{HeaderMap, HeaderName, HeaderValue};

pub(crate) const MAX_CLIENTS: usize = 100_000;
pub(crate) const RATELIMIT: HeaderName = HeaderName::from_static("ratelimit");
pub(crate) const RATELIMIT_POLICY: HeaderName = HeaderName::from_static("ratelimit-policy");

/// A fixed window of `limit` requests per `window`.
#[derive(Clone, Debug)]
pub(crate) struct Quota {
    pub(crate) name: &'static str,
    pub(crate) limit: u32,
    pub(crate) window: Duration,
}

/// The limits one class of client gets. Today every client is keyed by IP and
/// shares one policy; an API-key tier would pass its own policy and key.
#[derive(Clone, Debug)]
pub(crate) struct Policy {
    pub(crate) quotas: Vec<Quota>,
    /// Concurrent metered requests per client. `0` is unlimited.
    pub(crate) max_in_flight: u32,
}

impl Policy {
    pub(crate) fn is_unlimited(&self) -> bool {
        self.quotas.is_empty() && self.max_in_flight == 0
    }

    /// `RateLimit-Policy` per draft-ietf-httpapi-ratelimit-headers-12.
    fn header(&self) -> Option<HeaderValue> {
        if self.quotas.is_empty() {
            return None;
        }
        let items: Vec<String> = self
            .quotas
            .iter()
            .map(|quota| {
                format!(
                    "\"{}\";q={};w={}",
                    quota.name,
                    quota.limit,
                    quota.window.as_secs()
                )
            })
            .collect();
        HeaderValue::from_str(&items.join(", ")).ok()
    }
}

#[derive(Clone)]
pub(crate) struct RateLimiter {
    policy: Arc<Policy>,
    policy_header: Option<HeaderValue>,
    clients: Arc<Mutex<Clients>>,
}

struct Clients {
    map: HashMap<String, Client>,
    capacity: usize,
}

struct Client {
    windows: Vec<Window>,
    in_flight: u32,
    last_seen: Instant,
    /// When every window has run out; past this the entry holds no state worth keeping.
    expires: Instant,
}

#[derive(Clone, Copy)]
struct Window {
    start: Instant,
    count: u32,
}

/// What the client has left after (or, on rejection, without) this request.
pub(crate) struct Usage {
    items: Vec<QuotaUsage>,
}

struct QuotaUsage {
    name: &'static str,
    available: u32,
    reset: u64,
}

pub(crate) struct Admitted {
    pub(crate) usage: Usage,
    _slot: Option<InFlight>,
}

pub(crate) struct Rejected {
    pub(crate) reason: Reason,
    pub(crate) retry_after: u64,
    pub(crate) usage: Usage,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Reason {
    Quota(&'static str),
    Concurrency,
}

impl Reason {
    pub(crate) fn message(self) -> String {
        match self {
            Self::Quota("daily") => "daily quota exceeded".to_string(),
            Self::Quota(_) => "rate limit exceeded".to_string(),
            Self::Concurrency => "too many concurrent requests".to_string(),
        }
    }
}

/// Releases the client's in-flight slot when the response is done.
struct InFlight {
    clients: Arc<Mutex<Clients>>,
    key: String,
}

impl Drop for InFlight {
    fn drop(&mut self) {
        let mut clients = lock(&self.clients);
        if let Some(client) = clients.map.get_mut(&self.key) {
            client.in_flight = client.in_flight.saturating_sub(1);
        }
    }
}

impl RateLimiter {
    pub(crate) fn new(policy: Policy, capacity: usize) -> Self {
        Self {
            policy_header: policy.header(),
            policy: Arc::new(policy),
            clients: Arc::new(Mutex::new(Clients {
                map: HashMap::new(),
                capacity: capacity.max(1),
            })),
        }
    }

    pub(crate) fn is_unlimited(&self) -> bool {
        self.policy.is_unlimited()
    }

    pub(crate) fn admit(&self, key: &str) -> Result<Admitted, Rejected> {
        self.admit_at(key, Instant::now())
    }

    fn admit_at(&self, key: &str, now: Instant) -> Result<Admitted, Rejected> {
        let policy = &self.policy;
        let mut clients = lock(&self.clients);
        if !clients.map.contains_key(key) {
            clients.make_room(now);
        }
        let client = clients.map.entry(key.to_owned()).or_insert_with(|| Client {
            windows: Vec::new(),
            in_flight: 0,
            last_seen: now,
            expires: now,
        });
        client.last_seen = now;
        if client.windows.len() != policy.quotas.len() {
            client.windows = vec![
                Window {
                    start: now,
                    count: 0
                };
                policy.quotas.len()
            ];
        }
        for (window, quota) in client.windows.iter_mut().zip(&policy.quotas) {
            if now.saturating_duration_since(window.start) >= quota.window {
                *window = Window {
                    start: now,
                    count: 0,
                };
            }
        }

        let exhausted = client
            .windows
            .iter()
            .zip(&policy.quotas)
            .filter(|(window, quota)| window.count >= quota.limit)
            .map(|(window, quota)| (quota.name, reset_secs(window, quota, now)))
            .max_by_key(|(_, reset)| *reset);
        if let Some((name, reset)) = exhausted {
            return Err(Rejected {
                reason: Reason::Quota(name),
                retry_after: reset,
                usage: usage(client, policy, now),
            });
        }
        if policy.max_in_flight > 0 && client.in_flight >= policy.max_in_flight {
            return Err(Rejected {
                reason: Reason::Concurrency,
                retry_after: 1,
                usage: usage(client, policy, now),
            });
        }

        for window in &mut client.windows {
            window.count += 1;
        }
        client.expires = client
            .windows
            .iter()
            .zip(&policy.quotas)
            .map(|(window, quota)| window.start + quota.window)
            .max()
            .unwrap_or(now);
        let slot = (policy.max_in_flight > 0).then(|| {
            client.in_flight += 1;
            InFlight {
                clients: Arc::clone(&self.clients),
                key: key.to_owned(),
            }
        });
        Ok(Admitted {
            usage: usage(client, policy, now),
            _slot: slot,
        })
    }

    pub(crate) fn write_headers(&self, usage: &Usage, headers: &mut HeaderMap) {
        if let Some(policy) = &self.policy_header {
            headers.insert(RATELIMIT_POLICY, policy.clone());
        }
        if let Some(value) = usage.header() {
            headers.insert(RATELIMIT, value);
        }
    }

    #[cfg(test)]
    pub(crate) fn tracked(&self) -> usize {
        lock(&self.clients).map.len()
    }
}

impl Clients {
    /// Called before inserting a new key. Drops expired idle entries first; if
    /// the table is still full, evicts the least recently seen eighth so one
    /// flood of new addresses cannot lock everyone else out.
    fn make_room(&mut self, now: Instant) {
        if self.map.len() < self.capacity {
            return;
        }
        self.map
            .retain(|_, client| client.in_flight > 0 || client.expires > now);
        if self.map.len() < self.capacity {
            return;
        }
        let mut seen: Vec<Instant> = self.map.values().map(|client| client.last_seen).collect();
        let cut = seen.len() / 8;
        let (_, threshold, _) = seen.select_nth_unstable(cut);
        let threshold = *threshold;
        self.map.retain(|_, client| client.last_seen > threshold);
    }
}

impl Usage {
    fn header(&self) -> Option<HeaderValue> {
        if self.items.is_empty() {
            return None;
        }
        let items: Vec<String> = self
            .items
            .iter()
            .map(|item| format!("\"{}\";a={};w={}", item.name, item.available, item.reset))
            .collect();
        HeaderValue::from_str(&items.join(", ")).ok()
    }
}

fn usage(client: &Client, policy: &Policy, now: Instant) -> Usage {
    Usage {
        items: client
            .windows
            .iter()
            .zip(&policy.quotas)
            .map(|(window, quota)| QuotaUsage {
                name: quota.name,
                available: quota.limit.saturating_sub(window.count),
                reset: reset_secs(window, quota, now),
            })
            .collect(),
    }
}

fn reset_secs(window: &Window, quota: &Quota, now: Instant) -> u64 {
    let left = quota
        .window
        .saturating_sub(now.saturating_duration_since(window.start));
    let whole = left.as_secs();
    if left.subsec_nanos() == 0 {
        whole.max(1)
    } else {
        whole.saturating_add(1)
    }
}

fn lock(clients: &Mutex<Clients>) -> std::sync::MutexGuard<'_, Clients> {
    clients.lock().unwrap_or_else(|err| err.into_inner())
}

#[cfg(test)]
mod tests {
    use super::{Policy, Quota, RateLimiter, Reason};
    use axum::http::HeaderMap;
    use std::time::{Duration, Instant};

    fn policy(burst: u32, daily: u32, in_flight: u32) -> Policy {
        Policy {
            quotas: vec![
                Quota {
                    name: "burst",
                    limit: burst,
                    window: Duration::from_secs(60),
                },
                Quota {
                    name: "daily",
                    limit: daily,
                    window: Duration::from_secs(86_400),
                },
            ],
            max_in_flight: in_flight,
        }
    }

    #[test]
    fn the_daily_quota_outlasts_the_burst_window() {
        let limiter = RateLimiter::new(policy(2, 3, 0), 16);
        let start = Instant::now();
        assert!(limiter.admit_at("ip:a", start).is_ok());
        assert!(limiter.admit_at("ip:a", start).is_ok());
        let burst = limiter.admit_at("ip:a", start).err().unwrap();
        assert_eq!(burst.reason, Reason::Quota("burst"));
        assert_eq!(burst.retry_after, 60);

        let later = start + Duration::from_secs(61);
        assert!(limiter.admit_at("ip:a", later).is_ok());
        let daily = limiter.admit_at("ip:a", later).err().unwrap();
        assert_eq!(daily.reason, Reason::Quota("daily"));
        assert_eq!(daily.retry_after, 86_400 - 61);
        assert_eq!(daily.reason.message(), "daily quota exceeded");

        let next_day = start + Duration::from_secs(86_400);
        assert!(limiter.admit_at("ip:a", next_day).is_ok());
        assert!(limiter.admit_at("ip:b", start).is_ok());
    }

    #[test]
    fn headers_report_every_policy() {
        let limiter = RateLimiter::new(policy(60, 1000, 0), 16);
        let start = Instant::now();
        let admitted = limiter.admit_at("ip:a", start).ok().unwrap();
        let mut headers = HeaderMap::new();
        limiter.write_headers(&admitted.usage, &mut headers);
        assert_eq!(
            headers["ratelimit-policy"],
            "\"burst\";q=60;w=60, \"daily\";q=1000;w=86400"
        );
        assert_eq!(
            headers["ratelimit"],
            "\"burst\";a=59;w=60, \"daily\";a=999;w=86400"
        );
    }

    #[test]
    fn in_flight_slots_are_released_when_the_request_finishes() {
        let limiter = RateLimiter::new(policy(100, 100, 1), 16);
        let first = limiter.admit("ip:a").ok().unwrap();
        let second = limiter.admit("ip:a").err().unwrap();
        assert_eq!(second.reason, Reason::Concurrency);
        assert_eq!(second.retry_after, 1);
        assert!(limiter.admit("ip:b").is_ok());
        drop(first);
        assert!(limiter.admit("ip:a").is_ok());
    }

    #[test]
    fn a_flood_of_new_clients_evicts_the_oldest_instead_of_locking_out() {
        let limiter = RateLimiter::new(policy(1, 10, 0), 16);
        let start = Instant::now();
        assert!(limiter.admit_at("ip:early", start).is_ok());
        for n in 0..200 {
            let at = start + Duration::from_millis(n + 1);
            assert!(limiter.admit_at(&format!("ip:{n}"), at).is_ok(), "{n}");
            assert!(limiter.tracked() <= 16);
        }
        let recent = start + Duration::from_millis(200);
        assert!(limiter.admit_at("ip:199", recent).is_err());
    }

    #[test]
    fn expired_entries_are_dropped_before_live_ones() {
        let limiter = RateLimiter::new(policy(1, 1, 0), 4);
        let start = Instant::now();
        for key in ["ip:a", "ip:b", "ip:c", "ip:d"] {
            assert!(limiter.admit_at(key, start).is_ok());
        }
        let next_day = start + Duration::from_secs(86_401);
        assert!(limiter.admit_at("ip:e", next_day).is_ok());
        assert_eq!(limiter.tracked(), 1);
    }
}
