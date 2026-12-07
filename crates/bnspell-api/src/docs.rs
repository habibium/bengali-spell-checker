use utoipa::OpenApi;
use utoipa::openapi::schema::Schema;
use utoipa::openapi::{
    Content, ExternalDocs, Header, InfoBuilder, License, Object, OpenApi as Spec, Ref, RefOr,
    Response, Server, Type,
};

use crate::guard::ServerConfig;

pub(crate) const DOCS_HTML: &str = include_str!("docs.html");

/// Routes that go through the rate limiter, the per-request deadline and the work cap.
pub(crate) const METERED: [&str; 2] = ["/api/check", "/api/suggest"];

#[derive(OpenApi)]
#[openapi(tags(
    (name = "spelling", description = "Check text and get suggestions."),
    (name = "health", description = "Readiness probes. Not rate limited."),
))]
pub(crate) struct ApiDoc;

/// Fills in what depends on runtime config, and the responses the middleware
/// adds, so the served document matches this process.
pub(crate) fn finish(spec: &mut Spec, server: &ServerConfig) {
    spec.info = InfoBuilder::new()
        .title("Bengali Spell Checker API")
        .version(env!("CARGO_PKG_VERSION"))
        .description(Some(description(server)))
        .license(Some(
            License::builder()
                .name("GPL-3.0-only")
                .identifier(Some("GPL-3.0-only"))
                .build(),
        ))
        .build();
    spec.external_docs = Some(
        ExternalDocs::builder()
            .url(env!("CARGO_PKG_REPOSITORY"))
            .description(Some("Source code, self-hosting and the Docker image"))
            .build(),
    );
    spec.servers = Some(vec![match &server.public_url {
        Some(url) => Server::new(url.as_str()),
        None => Server::builder()
            .url("/")
            .description(Some("This server"))
            .build(),
    }]);

    if let Some(RefOr::T(Schema::Object(request))) = spec
        .components
        .as_mut()
        .and_then(|components| components.schemas.get_mut("CheckRequest"))
        && let Some(RefOr::T(Schema::Object(text))) = request.properties.get_mut("text")
    {
        text.max_length = Some(server.max_text_length);
    }

    let components = spec.components.get_or_insert_with(Default::default);
    let limited = !server.policy().quotas.is_empty();
    if limited {
        components.headers.insert(
            "RateLimit-Policy".into(),
            RefOr::T(string_header(
                "The client's quota policies: name, `q` (requests allowed), `w` (window in seconds).",
                "\"burst\";q=30;w=60, \"daily\";q=3000;w=86400",
            )),
        );
        components.headers.insert(
            "RateLimit".into(),
            RefOr::T(string_header(
                "What is left in each policy: `a` (requests available), `w` (seconds until the window resets).",
                "\"burst\";a=29;w=60, \"daily\";a=2999;w=86400",
            )),
        );
    }
    components
        .headers
        .insert("Retry-After".into(), RefOr::T(retry_after()));
    components.responses.insert(
        "RequestTimeout".into(),
        RefOr::T(error_response(
            "The request ran past `BNSPELL_REQUEST_TIMEOUT_SECS`. Work stops between suggestions once the deadline passes, so send shorter text or `\"suggestions\": false`.",
            "request timed out",
        )),
    );
    let limiter_on = !server.policy().is_unlimited();
    if limiter_on {
        let mut response = error_response(
            "A per-client limit was hit. The message names it: `rate limit exceeded` (burst window), `daily quota exceeded`, or `too many concurrent requests`. Wait `Retry-After` seconds.",
            "rate limit exceeded",
        );
        response
            .headers
            .insert("Retry-After".into(), header_ref("Retry-After"));
        if limited {
            add_usage_headers(&mut response);
        }
        components
            .responses
            .insert("TooManyRequests".into(), RefOr::T(response));
    }
    let mut busy = error_response(
        "Every slot for spell-checking work is taken and the request waited `BNSPELL_QUEUE_TIMEOUT_MS` without getting one. Retry after `Retry-After` seconds.",
        "server busy",
    );
    busy.headers
        .insert("Retry-After".into(), header_ref("Retry-After"));
    components
        .responses
        .insert("ServerBusy".into(), RefOr::T(busy));

    for path in METERED {
        let Some(item) = spec.paths.paths.get_mut(path) else {
            continue;
        };
        for operation in [item.get.as_mut(), item.post.as_mut()]
            .into_iter()
            .flatten()
        {
            let responses = &mut operation.responses.responses;
            for (status, response) in responses.iter_mut() {
                let RefOr::T(response) = response else {
                    continue;
                };
                if limited {
                    add_usage_headers(response);
                }
                if path == "/api/check" && status == "413" {
                    let message =
                        format!("text must be at most {} characters", server.max_text_length);
                    for content in response.content.values_mut() {
                        if let RefOr::T(content) = content {
                            content.example = Some(serde_json::json!({ "error": message }));
                        }
                    }
                }
            }
            responses.insert("408".into(), response_ref("RequestTimeout"));
            if limiter_on {
                responses.insert("429".into(), response_ref("TooManyRequests"));
            }
            responses.insert("503".into(), response_ref("ServerBusy"));
        }
    }
}

fn description(server: &ServerConfig) -> String {
    let mut limits = Vec::new();
    if server.rate_limit_requests > 0 {
        limits.push(format!(
            "- {} requests per {} seconds per client (`burst`)",
            server.rate_limit_requests,
            server.rate_limit_window.as_secs()
        ));
    }
    if server.daily_limit > 0 {
        limits.push(format!(
            "- {} requests per 24 hours per client, counted from the first request (`daily`)",
            server.daily_limit
        ));
    }
    if server.client_concurrency > 0 {
        let noun = if server.client_concurrency == 1 {
            "request"
        } else {
            "requests"
        };
        limits.push(format!(
            "- {} {noun} in flight at once per client",
            server.client_concurrency
        ));
    }
    limits.push(format!(
        "- `text` up to {} UTF-16 code units; `word` up to 1000",
        server.max_text_length
    ));
    limits.push(format!(
        "- {} spell-checking jobs at once across all clients; others wait up to {} ms, then get 503",
        server.max_concurrency,
        server.queue_timeout.as_millis()
    ));
    limits.push(format!(
        "- {} seconds per request",
        server.request_timeout.as_secs()
    ));
    format!(
        "Offline Bengali spell checker. Bangla Academy spelling is the standard.\n\n\
         Limits on this server:\n\n{}\n\n\
         A client is one IPv4 address or one IPv6 /64. `/health`, `/api/health`, `/docs` and \
         `/openapi.json` are not metered. Metered responses carry `RateLimit-Policy` and \
         `RateLimit` ([draft-ietf-httpapi-ratelimit-headers-12]\
         (https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/)), for example \
         `RateLimit-Policy: \"burst\";q=30;w=60, \"daily\";q=3000;w=86400` and \
         `RateLimit: \"burst\";a=29;w=60, \"daily\";a=2999;w=86400`, where `a` is what is left \
         and `w` the seconds until that window resets. A 429 or 503 also sends `Retry-After`.\n\n\
         The public instance is free for reasonable use. For heavier use, run your own copy: \
         the server is open source and ships as a Docker image.",
        limits.join("\n")
    )
}

fn add_usage_headers(response: &mut Response) {
    for name in ["RateLimit-Policy", "RateLimit"] {
        response.headers.insert(name.into(), header_ref(name));
    }
}

fn header_ref(name: &str) -> RefOr<Header> {
    RefOr::Ref(Ref::new(format!("#/components/headers/{name}")))
}

fn response_ref(name: &str) -> RefOr<Response> {
    RefOr::Ref(Ref::from_response_name(name))
}

fn string_header(description: &str, example: &str) -> Header {
    Header::builder()
        .schema(Some(Object::with_type(Type::String)))
        .description(Some(description))
        .example(Some(example.into()))
        .build()
}

fn retry_after() -> Header {
    Header::builder()
        .schema(Some(
            Object::builder()
                .schema_type(Type::Integer)
                .minimum(Some(1)),
        ))
        .description(Some("Seconds to wait before retrying."))
        .example(Some(1.into()))
        .build()
}

fn error_response(description: &str, message: &str) -> Response {
    Response::builder()
        .description(description)
        .content(
            "application/json",
            Content::builder()
                .schema(Some(RefOr::Ref(Ref::from_schema_name("ErrorBody"))))
                .example(Some(serde_json::json!({ "error": message })))
                .build(),
        )
        .build()
}
