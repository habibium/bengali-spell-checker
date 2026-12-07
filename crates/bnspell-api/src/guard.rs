use std::net::{IpAddr, Ipv6Addr};
use std::time::Duration;

use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, header};
use tower_http::cors::{AllowOrigin, Any, CorsLayer};

use crate::limit::{MAX_CLIENTS, Policy, Quota, RATELIMIT, RATELIMIT_POLICY, RateLimiter};

pub(crate) const DEFAULT_MAX_BODY_BYTES: usize = 1024 * 1024;
pub(crate) const DEFAULT_MAX_TEXT_LENGTH: usize = 100_000;
const MAX_CONFIGURABLE_BODY_BYTES: u64 = 8 * 1024 * 1024;
const MAX_CONFIGURABLE_TEXT_LENGTH: u64 = 1_000_000;
const DEFAULT_TIMEOUT_SECS: u64 = 30;
const DEFAULT_RATE_LIMIT: u32 = 60;
const DEFAULT_RATE_WINDOW_SECS: u64 = 60;
const DEFAULT_QUEUE_TIMEOUT_MS: u64 = 2_000;
const MAX_QUEUE_TIMEOUT_MS: u64 = 60_000;
const MAX_WINDOW_SECS: u64 = 24 * 60 * 60;
const DAY: Duration = Duration::from_secs(24 * 60 * 60);
const PREFLIGHT_MAX_AGE: Duration = Duration::from_secs(24 * 60 * 60);

/// HTTP limits for one process. Defaults allow localhost browser callers and a
/// modest per-IP rate. `from_env` is what the binary uses.
pub struct ServerConfig {
    pub(crate) max_body_bytes: usize,
    pub(crate) max_text_length: usize,
    pub(crate) request_timeout: Duration,
    pub(crate) cors: CorsPolicy,
    pub(crate) rate_limit_requests: u32,
    pub(crate) rate_limit_window: Duration,
    pub(crate) daily_limit: u32,
    pub(crate) client_concurrency: u32,
    pub(crate) max_concurrency: usize,
    pub(crate) queue_timeout: Duration,
    pub(crate) trust_proxy: bool,
    pub(crate) client_ip_header: Option<HeaderName>,
    /// The `servers` URL in the OpenAPI document; `None` serves a relative `/`.
    pub(crate) public_url: Option<String>,
}

#[derive(Clone)]
pub(crate) enum CorsPolicy {
    /// Any http(s) origin whose host is localhost, 127.0.0.1, or ::1.
    Localhost,
    Allowlist(Vec<HeaderValue>),
    /// `Access-Control-Allow-Origin: *`, never with credentials.
    Public,
}

impl Default for ServerConfig {
    fn default() -> Self {
        Self {
            max_body_bytes: DEFAULT_MAX_BODY_BYTES,
            max_text_length: DEFAULT_MAX_TEXT_LENGTH,
            request_timeout: Duration::from_secs(DEFAULT_TIMEOUT_SECS),
            cors: CorsPolicy::Localhost,
            rate_limit_requests: DEFAULT_RATE_LIMIT,
            rate_limit_window: Duration::from_secs(DEFAULT_RATE_WINDOW_SECS),
            daily_limit: 0,
            client_concurrency: 0,
            max_concurrency: default_concurrency(),
            queue_timeout: Duration::from_millis(DEFAULT_QUEUE_TIMEOUT_MS),
            trust_proxy: false,
            client_ip_header: None,
            public_url: None,
        }
    }
}

#[derive(Default)]
struct EnvSettings<'a> {
    cors_origins: Option<&'a str>,
    trusted_proxy: Option<&'a str>,
    client_ip_header: Option<&'a str>,
    max_body_bytes: Option<&'a str>,
    max_text_length: Option<&'a str>,
    request_timeout_secs: Option<&'a str>,
    rate_limit: Option<&'a str>,
    rate_window_secs: Option<&'a str>,
    daily_limit: Option<&'a str>,
    client_concurrency: Option<&'a str>,
    max_concurrency: Option<&'a str>,
    queue_timeout_ms: Option<&'a str>,
    public_url: Option<&'a str>,
}

impl ServerConfig {
    pub fn from_env() -> Result<Self, String> {
        let names = [
            "BNSPELL_CORS_ORIGINS",
            "BNSPELL_TRUSTED_PROXY",
            "BNSPELL_CLIENT_IP_HEADER",
            "BNSPELL_MAX_BODY_BYTES",
            "BNSPELL_MAX_TEXT_LENGTH",
            "BNSPELL_REQUEST_TIMEOUT_SECS",
            "BNSPELL_RATE_LIMIT",
            "BNSPELL_RATE_WINDOW_SECS",
            "BNSPELL_DAILY_LIMIT",
            "BNSPELL_CLIENT_CONCURRENCY",
            "BNSPELL_MAX_CONCURRENCY",
            "BNSPELL_QUEUE_TIMEOUT_MS",
            "BNSPELL_PUBLIC_URL",
        ];
        let mut values: [Option<String>; 13] = Default::default();
        for (value, name) in values.iter_mut().zip(names) {
            *value = optional_var(name)?;
        }
        let [
            cors_origins,
            trusted_proxy,
            client_ip_header,
            max_body_bytes,
            max_text_length,
            request_timeout_secs,
            rate_limit,
            rate_window_secs,
            daily_limit,
            client_concurrency,
            max_concurrency,
            queue_timeout_ms,
            public_url,
        ] = &values;
        Self::from_settings(EnvSettings {
            cors_origins: cors_origins.as_deref(),
            trusted_proxy: trusted_proxy.as_deref(),
            client_ip_header: client_ip_header.as_deref(),
            max_body_bytes: max_body_bytes.as_deref(),
            max_text_length: max_text_length.as_deref(),
            request_timeout_secs: request_timeout_secs.as_deref(),
            rate_limit: rate_limit.as_deref(),
            rate_window_secs: rate_window_secs.as_deref(),
            daily_limit: daily_limit.as_deref(),
            client_concurrency: client_concurrency.as_deref(),
            max_concurrency: max_concurrency.as_deref(),
            queue_timeout_ms: queue_timeout_ms.as_deref(),
            public_url: public_url.as_deref(),
        })
    }

    fn from_settings(settings: EnvSettings<'_>) -> Result<Self, String> {
        let max_body = parse_u64(
            "BNSPELL_MAX_BODY_BYTES",
            settings.max_body_bytes,
            DEFAULT_MAX_BODY_BYTES as u64,
        )?;
        let max_body_bytes = usize::try_from(in_range(
            "BNSPELL_MAX_BODY_BYTES",
            max_body,
            MAX_CONFIGURABLE_BODY_BYTES,
        )?)
        .map_err(|_| "BNSPELL_MAX_BODY_BYTES does not fit in usize".to_string())?;
        let max_text = parse_u64(
            "BNSPELL_MAX_TEXT_LENGTH",
            settings.max_text_length,
            DEFAULT_MAX_TEXT_LENGTH as u64,
        )?;
        let max_text_length = usize::try_from(in_range(
            "BNSPELL_MAX_TEXT_LENGTH",
            max_text,
            MAX_CONFIGURABLE_TEXT_LENGTH,
        )?)
        .map_err(|_| "BNSPELL_MAX_TEXT_LENGTH does not fit in usize".to_string())?;
        let timeout_secs = parse_u64(
            "BNSPELL_REQUEST_TIMEOUT_SECS",
            settings.request_timeout_secs,
            DEFAULT_TIMEOUT_SECS,
        )?;
        let rate_window_secs = parse_u64(
            "BNSPELL_RATE_WINDOW_SECS",
            settings.rate_window_secs,
            DEFAULT_RATE_WINDOW_SECS,
        )?;
        let max_concurrency = parse_u64(
            "BNSPELL_MAX_CONCURRENCY",
            settings.max_concurrency,
            default_concurrency() as u64,
        )?;
        let max_concurrency = usize::try_from(in_range(
            "BNSPELL_MAX_CONCURRENCY",
            max_concurrency,
            // tokio's Semaphore caps permits well above this.
            1024,
        )?)
        .map_err(|_| "BNSPELL_MAX_CONCURRENCY does not fit in usize".to_string())?;
        let queue_timeout_ms = parse_u64(
            "BNSPELL_QUEUE_TIMEOUT_MS",
            settings.queue_timeout_ms,
            DEFAULT_QUEUE_TIMEOUT_MS,
        )?;
        if queue_timeout_ms > MAX_QUEUE_TIMEOUT_MS {
            return Err(format!(
                "BNSPELL_QUEUE_TIMEOUT_MS must be at most {MAX_QUEUE_TIMEOUT_MS}"
            ));
        }
        Ok(Self {
            max_body_bytes,
            max_text_length,
            request_timeout: window_secs("BNSPELL_REQUEST_TIMEOUT_SECS", timeout_secs)?,
            cors: parse_cors(settings.cors_origins)?,
            rate_limit_requests: parse_u32(
                "BNSPELL_RATE_LIMIT",
                settings.rate_limit,
                DEFAULT_RATE_LIMIT,
            )?,
            rate_limit_window: window_secs("BNSPELL_RATE_WINDOW_SECS", rate_window_secs)?,
            daily_limit: parse_u32("BNSPELL_DAILY_LIMIT", settings.daily_limit, 0)?,
            client_concurrency: parse_u32(
                "BNSPELL_CLIENT_CONCURRENCY",
                settings.client_concurrency,
                0,
            )?,
            max_concurrency,
            queue_timeout: Duration::from_millis(queue_timeout_ms),
            trust_proxy: parse_flag("BNSPELL_TRUSTED_PROXY", settings.trusted_proxy)?,
            client_ip_header: parse_header_name(
                "BNSPELL_CLIENT_IP_HEADER",
                settings.client_ip_header,
            )?,
            public_url: parse_public_url(settings.public_url)?,
        })
    }

    pub(crate) fn cors_layer(&self) -> CorsLayer {
        let origin = match &self.cors {
            CorsPolicy::Localhost => {
                AllowOrigin::predicate(|origin, _| origin.to_str().is_ok_and(is_localhost_origin))
            }
            CorsPolicy::Allowlist(origins) => AllowOrigin::list(origins.clone()),
            CorsPolicy::Public => AllowOrigin::any(),
        };
        CorsLayer::new()
            .allow_origin(origin)
            .allow_methods([Method::GET, Method::HEAD, Method::POST, Method::OPTIONS])
            .allow_headers(Any)
            .expose_headers([RATELIMIT, RATELIMIT_POLICY, header::RETRY_AFTER])
            .max_age(PREFLIGHT_MAX_AGE)
    }

    pub(crate) fn policy(&self) -> Policy {
        let mut quotas = Vec::new();
        if self.rate_limit_requests > 0 {
            quotas.push(Quota {
                name: "burst",
                limit: self.rate_limit_requests,
                window: self.rate_limit_window,
            });
        }
        if self.daily_limit > 0 {
            quotas.push(Quota {
                name: "daily",
                limit: self.daily_limit,
                window: DAY,
            });
        }
        Policy {
            quotas,
            max_in_flight: self.client_concurrency,
        }
    }

    pub(crate) fn rate_limiter(&self) -> RateLimiter {
        RateLimiter::new(self.policy(), MAX_CLIENTS)
    }

    pub(crate) fn client_identity(&self) -> ClientIdentity {
        ClientIdentity {
            header: self.client_ip_header.clone(),
            trust_proxy: self.trust_proxy,
        }
    }
}

/// Resolves the key a request is metered under. An API-key tier would add a
/// resolver here that returns `key:<id>` before falling back to the address.
#[derive(Clone)]
pub(crate) struct ClientIdentity {
    header: Option<HeaderName>,
    trust_proxy: bool,
}

impl ClientIdentity {
    pub(crate) fn key(&self, headers: &HeaderMap, peer: Option<IpAddr>) -> String {
        let from_header = self
            .header
            .as_ref()
            .and_then(|name| headers.get(name))
            .and_then(|value| value.to_str().ok())
            .and_then(|value| parse_ip_token(value.trim()));
        let from_proxy = if self.trust_proxy {
            forwarded_ip(headers)
        } else {
            None
        };
        match from_header.or(from_proxy).or(peer) {
            Some(ip) => format!("ip:{}", bucket(ip)),
            None => "ip:unknown".to_string(),
        }
    }
}

/// One IPv6 subscriber usually holds a whole /64, so per-address keys would let
/// a single client rotate through unlimited buckets.
fn bucket(ip: IpAddr) -> String {
    match ip {
        IpAddr::V4(v4) => v4.to_string(),
        IpAddr::V6(v6) => match v6.to_ipv4_mapped() {
            Some(v4) => v4.to_string(),
            None => {
                let prefix = u128::from(v6) & !((1u128 << 64) - 1);
                format!("{}/64", Ipv6Addr::from(prefix))
            }
        },
    }
}

fn default_concurrency() -> usize {
    std::thread::available_parallelism().map_or(2, std::num::NonZero::get)
}

/// With one trusted reverse proxy, the rightmost X-Forwarded-For entry is the
/// peer that proxy accepted. Entries to its left are whatever the client sent.
fn forwarded_ip(headers: &HeaderMap) -> Option<IpAddr> {
    let value = headers.get("x-forwarded-for")?.to_str().ok()?;
    value
        .split(',')
        .rev()
        .map(str::trim)
        .find_map(parse_ip_token)
}

fn parse_ip_token(token: &str) -> Option<IpAddr> {
    let token = token.trim_matches(|ch| ch == '"' || ch == '[' || ch == ']');
    if let Ok(ip) = token.parse::<IpAddr>() {
        return Some(ip);
    }
    let (host, port) = token.rsplit_once(':')?;
    if port.is_empty() || !port.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    host.trim_end_matches(']').parse().ok()
}

fn optional_var(name: &str) -> Result<Option<String>, String> {
    match std::env::var(name) {
        Ok(value) => Ok(Some(value)),
        Err(std::env::VarError::NotPresent) => Ok(None),
        Err(std::env::VarError::NotUnicode(_)) => Err(format!("{name} is not valid Unicode")),
    }
}

fn parse_cors(value: Option<&str>) -> Result<CorsPolicy, String> {
    let Some(value) = value.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(CorsPolicy::Localhost);
    };
    if value == "*" {
        return Ok(CorsPolicy::Public);
    }
    let mut origins = Vec::new();
    for entry in value.split(',') {
        let entry = entry.trim();
        if entry.is_empty() {
            continue;
        }
        origins.push(parse_origin(entry)?);
    }
    if origins.is_empty() {
        return Err("BNSPELL_CORS_ORIGINS is empty".to_string());
    }
    Ok(CorsPolicy::Allowlist(origins))
}

fn parse_origin(value: &str) -> Result<HeaderValue, String> {
    if value.contains('*') {
        return Err(
            "BNSPELL_CORS_ORIGINS must be `*` alone or a list of exact origins".to_string(),
        );
    }
    if !(value.starts_with("http://") || value.starts_with("https://")) {
        return Err(format!("invalid BNSPELL_CORS_ORIGINS entry: {value}"));
    }
    let rest = value.split_once("://").map(|(_, rest)| rest).unwrap_or("");
    if rest.is_empty()
        || rest.contains('/')
        || rest.contains('?')
        || rest.contains('#')
        || rest.contains('@')
        || rest.contains(' ')
    {
        return Err(format!("invalid BNSPELL_CORS_ORIGINS entry: {value}"));
    }
    HeaderValue::from_str(value).map_err(|_| format!("invalid BNSPELL_CORS_ORIGINS entry: {value}"))
}

fn is_localhost_origin(origin: &str) -> bool {
    let Some(authority) = origin
        .strip_prefix("http://")
        .or_else(|| origin.strip_prefix("https://"))
    else {
        return false;
    };
    if authority.is_empty()
        || authority.contains('/')
        || authority.contains('@')
        || authority.contains('?')
        || authority.contains('#')
    {
        return false;
    }
    matches!(host_of(authority), "localhost" | "127.0.0.1" | "::1")
}

fn host_of(authority: &str) -> &str {
    if let Some(rest) = authority.strip_prefix('[') {
        let Some((host, after)) = rest.split_once(']') else {
            return "";
        };
        if after.is_empty()
            || (after.starts_with(':')
                && !after[1..].is_empty()
                && after[1..].bytes().all(|byte| byte.is_ascii_digit()))
        {
            return host;
        }
        return "";
    }
    match authority.rsplit_once(':') {
        Some((host, port))
            if !host.is_empty()
                && !host.contains(':')
                && !port.is_empty()
                && port.bytes().all(|byte| byte.is_ascii_digit()) =>
        {
            host
        }
        _ => authority,
    }
}

fn parse_public_url(value: Option<&str>) -> Result<Option<String>, String> {
    let Some(value) = value.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(None);
    };
    let rest = value
        .strip_prefix("https://")
        .or_else(|| value.strip_prefix("http://"));
    match rest {
        Some(rest) if !rest.is_empty() && !rest.contains(['?', '#', ' ', '@']) => {
            Ok(Some(value.trim_end_matches('/').to_string()))
        }
        _ => Err(format!("invalid BNSPELL_PUBLIC_URL: {value}")),
    }
}

fn parse_header_name(name: &str, value: Option<&str>) -> Result<Option<HeaderName>, String> {
    match value.map(str::trim) {
        None | Some("") => Ok(None),
        Some(text) => HeaderName::try_from(text)
            .map(Some)
            .map_err(|_| format!("invalid {name}: {text}")),
    }
}

fn parse_flag(name: &str, value: Option<&str>) -> Result<bool, String> {
    match value.map(str::trim) {
        None | Some("") | Some("0") | Some("false") => Ok(false),
        Some("1") | Some("true") => Ok(true),
        Some(other) => Err(format!("invalid {name}: {other}")),
    }
}

fn parse_u64(name: &str, value: Option<&str>, default: u64) -> Result<u64, String> {
    match value.map(str::trim) {
        None | Some("") => Ok(default),
        Some(text) => text
            .parse::<u64>()
            .map_err(|_| format!("invalid {name}: {text}")),
    }
}

fn parse_u32(name: &str, value: Option<&str>, default: u32) -> Result<u32, String> {
    let parsed = parse_u64(name, value, u64::from(default))?;
    u32::try_from(parsed).map_err(|_| format!("{name} must be at most {}", u32::MAX))
}

fn in_range(name: &str, value: u64, max: u64) -> Result<u64, String> {
    if value == 0 {
        return Err(format!("{name} must be at least 1"));
    }
    if value > max {
        return Err(format!("{name} must be at most {max}"));
    }
    Ok(value)
}

fn window_secs(name: &str, value: u64) -> Result<Duration, String> {
    Ok(Duration::from_secs(in_range(name, value, MAX_WINDOW_SECS)?))
}

#[cfg(test)]
mod tests {
    use super::{
        ClientIdentity, EnvSettings, ServerConfig, is_localhost_origin, parse_cors, parse_flag,
        parse_ip_token,
    };
    use axum::http::{HeaderMap, HeaderName, HeaderValue};
    use std::net::IpAddr;
    use std::time::Duration;

    fn identity(header: Option<&'static str>, trust_proxy: bool) -> ClientIdentity {
        ClientIdentity {
            header: header.map(HeaderName::from_static),
            trust_proxy,
        }
    }

    #[test]
    fn unset_env_matches_the_defaults() {
        let config = ServerConfig::from_settings(EnvSettings::default()).unwrap();
        assert_eq!(config.max_body_bytes, super::DEFAULT_MAX_BODY_BYTES);
        assert_eq!(config.max_text_length, 100_000);
        assert_eq!(config.request_timeout, Duration::from_secs(30));
        assert_eq!(config.rate_limit_requests, 60);
        assert_eq!(config.rate_limit_window, Duration::from_secs(60));
        assert_eq!(config.daily_limit, 0);
        assert_eq!(config.client_concurrency, 0);
        assert!(config.max_concurrency >= 1);
        assert_eq!(config.queue_timeout, Duration::from_secs(2));
        assert!(!config.trust_proxy);
        assert!(config.client_ip_header.is_none());
        assert!(matches!(config.cors, super::CorsPolicy::Localhost));
        assert_eq!(config.policy().quotas.len(), 1);
    }

    #[test]
    fn cors_star_alone_is_public_and_anything_else_with_a_star_is_rejected() {
        assert!(matches!(
            parse_cors(Some(" * ")).unwrap(),
            super::CorsPolicy::Public
        ));
        assert!(parse_cors(Some("*, https://app.example.com")).is_err());
        assert!(parse_cors(Some("https://*.example.com")).is_err());
        assert!(parse_cors(Some("https://example.com/app")).is_err());
        assert!(parse_cors(Some("example.com")).is_err());
        let policy = parse_cors(Some(" https://app.example.com, http://localhost:3000 ")).unwrap();
        match policy {
            super::CorsPolicy::Allowlist(origins) => {
                assert_eq!(
                    origins,
                    vec![
                        HeaderValue::from_static("https://app.example.com"),
                        HeaderValue::from_static("http://localhost:3000"),
                    ]
                );
            }
            _ => panic!("expected an allowlist"),
        }
    }

    #[test]
    fn localhost_origins_allow_loopback_hosts_only() {
        for origin in [
            "http://localhost:3000",
            "https://localhost",
            "http://127.0.0.1:8787",
            "http://[::1]:3000",
        ] {
            assert!(is_localhost_origin(origin), "{origin}");
        }
        for origin in [
            "https://hoppscotch.io",
            "http://localhost.evil.com",
            "http://evil.com@localhost",
            "http://127.0.0.1.example.com",
            "null",
        ] {
            assert!(!is_localhost_origin(origin), "{origin}");
        }
    }

    #[test]
    fn numeric_settings_reject_zero_and_garbage() {
        for settings in [
            EnvSettings {
                trusted_proxy: Some("yes"),
                ..EnvSettings::default()
            },
            EnvSettings {
                max_body_bytes: Some("0"),
                ..EnvSettings::default()
            },
            EnvSettings {
                max_text_length: Some("0"),
                ..EnvSettings::default()
            },
            EnvSettings {
                max_concurrency: Some("0"),
                ..EnvSettings::default()
            },
            EnvSettings {
                queue_timeout_ms: Some("60001"),
                ..EnvSettings::default()
            },
            EnvSettings {
                daily_limit: Some("-1"),
                ..EnvSettings::default()
            },
            EnvSettings {
                client_ip_header: Some("bad header"),
                ..EnvSettings::default()
            },
            EnvSettings {
                public_url: Some("bnspell-api.example.com"),
                ..EnvSettings::default()
            },
        ] {
            assert!(ServerConfig::from_settings(settings).is_err());
        }
        assert!(parse_flag("BNSPELL_TRUSTED_PROXY", Some("true")).unwrap());
        assert!(!parse_flag("BNSPELL_TRUSTED_PROXY", Some("false")).unwrap());
        let config = ServerConfig::from_settings(EnvSettings {
            trusted_proxy: Some("1"),
            client_ip_header: Some("CF-Connecting-IP"),
            max_body_bytes: Some("4096"),
            max_text_length: Some("20000"),
            request_timeout_secs: Some("5"),
            rate_limit: Some("0"),
            rate_window_secs: Some("10"),
            daily_limit: Some("2000"),
            client_concurrency: Some("2"),
            max_concurrency: Some("3"),
            queue_timeout_ms: Some("0"),
            public_url: Some("https://bnspell-api.example.com/"),
            ..EnvSettings::default()
        })
        .unwrap();
        assert!(config.trust_proxy);
        assert_eq!(
            config.client_ip_header,
            Some(HeaderName::from_static("cf-connecting-ip"))
        );
        assert_eq!(config.max_body_bytes, 4096);
        assert_eq!(config.max_text_length, 20_000);
        assert_eq!(config.request_timeout, Duration::from_secs(5));
        assert_eq!(config.rate_limit_requests, 0);
        assert_eq!(config.rate_limit_window, Duration::from_secs(10));
        assert_eq!(config.daily_limit, 2000);
        assert_eq!(config.client_concurrency, 2);
        assert_eq!(config.max_concurrency, 3);
        assert_eq!(config.queue_timeout, Duration::ZERO);
        assert_eq!(
            config.public_url.as_deref(),
            Some("https://bnspell-api.example.com")
        );
        let policy = config.policy();
        assert_eq!(policy.quotas.len(), 1);
        assert_eq!(policy.quotas[0].name, "daily");
        assert_eq!(policy.max_in_flight, 2);
    }

    #[test]
    fn forwarded_for_is_the_rightmost_address_and_only_when_trusted() {
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-forwarded-for",
            HeaderValue::from_static("9.9.9.9, 203.0.113.8"),
        );
        let peer: IpAddr = "198.51.100.4".parse().unwrap();
        assert_eq!(
            identity(None, false).key(&headers, Some(peer)),
            "ip:198.51.100.4"
        );
        assert_eq!(
            identity(None, true).key(&headers, Some(peer)),
            "ip:203.0.113.8"
        );
        assert_eq!(
            parse_ip_token("203.0.113.8:443").unwrap().to_string(),
            "203.0.113.8"
        );
        assert_eq!(
            parse_ip_token("[2001:db8::1]:443").unwrap().to_string(),
            "2001:db8::1"
        );
        assert_eq!(
            identity(None, false).key(&HeaderMap::new(), None),
            "ip:unknown"
        );
    }

    #[test]
    fn a_named_client_ip_header_wins_and_falls_back_when_missing_or_invalid() {
        let edge: IpAddr = "172.71.0.9".parse().unwrap();
        let mut headers = HeaderMap::new();
        headers.insert("x-forwarded-for", HeaderValue::from_static("172.71.0.9"));
        headers.insert(
            "cf-connecting-ip",
            HeaderValue::from_static(" 203.0.113.7 "),
        );
        let cloudflare = identity(Some("cf-connecting-ip"), true);
        assert_eq!(cloudflare.key(&headers, Some(edge)), "ip:203.0.113.7");
        assert_eq!(
            identity(None, true).key(&headers, Some(edge)),
            "ip:172.71.0.9"
        );

        headers.insert("cf-connecting-ip", HeaderValue::from_static("not an ip"));
        assert_eq!(cloudflare.key(&headers, Some(edge)), "ip:172.71.0.9");
        headers.remove("cf-connecting-ip");
        assert_eq!(cloudflare.key(&headers, Some(edge)), "ip:172.71.0.9");
        assert_eq!(
            identity(Some("cf-connecting-ip"), false).key(&headers, Some(edge)),
            "ip:172.71.0.9"
        );
    }

    #[test]
    fn ipv6_clients_share_a_64_and_mapped_v4_is_plain_v4() {
        let headers = HeaderMap::new();
        let a: IpAddr = "2001:db8:1:2:aaaa::1".parse().unwrap();
        let b: IpAddr = "2001:db8:1:2:bbbb::2".parse().unwrap();
        let other: IpAddr = "2001:db8:1:3::1".parse().unwrap();
        let mapped: IpAddr = "::ffff:203.0.113.4".parse().unwrap();
        let id = identity(None, false);
        assert_eq!(id.key(&headers, Some(a)), "ip:2001:db8:1:2::/64");
        assert_eq!(id.key(&headers, Some(a)), id.key(&headers, Some(b)));
        assert_ne!(id.key(&headers, Some(a)), id.key(&headers, Some(other)));
        assert_eq!(id.key(&headers, Some(mapped)), "ip:203.0.113.4");
    }
}
