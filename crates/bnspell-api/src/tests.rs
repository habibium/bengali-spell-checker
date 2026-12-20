use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::Router;
use axum::body::{Body, to_bytes};
use axum::extract::State;
use axum::extract::connect_info::ConnectInfo;
use axum::http::{Request, StatusCode, header};
use axum::middleware;
use bengali_spell_checker::SpellChecker;
use serde_json::{Value, json};
use tower::ServiceExt;

use super::guard::ServerConfig;
use super::{apply_timeout, router, router_with};

const AFF: &str = "\
SET UTF-8
FLAG UTF-8
SFX \u{0995} Y 1
SFX \u{0995} 0 \u{09AF}\u{09BC} .
REP 1
REP \u{09B8} \u{09B6}
";
const DIC: &str = "\
2
ঢাকা/\u{0995}
বাংলাদেশ
";

const TEXT: &str = "ঢাকা বাংলাদেস।";
const WORD: &str = "বাংলাদেস";

fn app() -> Router {
    let checker = SpellChecker::new(AFF, DIC).expect("sample dictionary");
    router(Arc::new(checker))
}

fn configured(server: ServerConfig) -> Router {
    let checker = SpellChecker::new(AFF, DIC).expect("sample dictionary");
    router_with(Arc::new(checker), server)
}

fn strict_app() -> Router {
    let checker = SpellChecker::new("SET UTF-8\nFLAG UTF-8\n", "2\nকলকাতা\nক্যালকাটা\n")
        .expect("dictionary")
        .with_variants("ক্যালকাটা\tকলকাতা\n");
    router(Arc::new(checker))
}

fn utf16_span(text: &str, word: &str) -> (usize, usize) {
    let byte_start = text.find(word).expect("word");
    let start = text[..byte_start].encode_utf16().count();
    let end = start + word.encode_utf16().count();
    (start, end)
}

async fn call(app: &Router, request: Request<Body>) -> (StatusCode, Value) {
    let response = app.clone().oneshot(request).await.expect("response");
    let status = response.status();
    let bytes = to_bytes(response.into_body(), usize::MAX)
        .await
        .expect("body");
    let json = serde_json::from_slice(&bytes).expect("json");
    (status, json)
}

fn check_request(body: &str) -> Request<Body> {
    Request::builder()
        .method("POST")
        .uri("/api/check")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(body.to_owned()))
        .unwrap()
}

fn suggest_uri(word: &str, limit: Option<&str>) -> String {
    let mut uri = format!("/api/suggest?word={}", form_encode(word));
    if let Some(limit) = limit {
        uri.push_str("&limit=");
        uri.push_str(&form_encode(limit));
    }
    uri
}

fn form_encode(value: &str) -> String {
    let mut out = String::new();
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(char::from(byte));
            }
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

#[tokio::test]
async fn health_is_ready_when_the_checker_is_already_loaded() {
    let app = app();
    for path in ["/api/health", "/health"] {
        let (status, body) = call(
            &app,
            Request::builder().uri(path).body(Body::empty()).unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body, json!({ "ready": true }));
    }
}

#[tokio::test]
async fn check_returns_misspellings_with_original_offsets_and_suggestions() {
    let (start, end) = utf16_span(TEXT, WORD);
    let byte_start = TEXT.find(WORD).unwrap();
    assert_eq!((start, end), (5, 13));
    assert_ne!(start, byte_start);

    let (status, body) = call(&app(), check_request(&json!({ "text": TEXT }).to_string())).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body,
        json!({
            "misspellings": [{ "word": WORD, "start": start, "end": end, "suggestions": ["বাংলাদেশ"] }]
        })
    );
}

#[tokio::test]
async fn check_omits_suggestions_when_suggestions_is_false() {
    let (start, end) = utf16_span(TEXT, WORD);
    let (status, body) = call(
        &app(),
        check_request(&json!({ "text": TEXT, "suggestions": false }).to_string()),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body,
        json!({ "misspellings": [{ "word": WORD, "start": start, "end": end }] })
    );
}

#[tokio::test]
async fn suggest_returns_corrections_for_a_misspelled_word() {
    let limits = [None, Some("1"), Some("20")];
    let app = app();
    for limit in limits {
        let (status, body) = call(
            &app,
            Request::builder()
                .uri(suggest_uri(WORD, limit))
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(
            body,
            json!({ "word": WORD, "correct": false, "suggestions": ["বাংলাদেশ"] })
        );
    }
}

#[tokio::test]
async fn suggest_returns_no_suggestions_for_a_correct_word() {
    let correct = "বাংলাদেশ";
    let (status, body) = call(
        &app(),
        Request::builder()
            .uri(suggest_uri(correct, None))
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body,
        json!({ "word": correct, "correct": true, "suggestions": [] })
    );
}

#[tokio::test]
async fn check_rejects_invalid_json() {
    let (status, body) = call(&app(), check_request("{")).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body, json!({ "error": "Invalid JSON" }));
}

#[tokio::test]
async fn check_rejects_a_missing_text_field() {
    let (status, body) = call(&app(), check_request("{}")).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body, json!({ "error": "text must be a string" }));
}

#[tokio::test]
async fn check_rejects_a_non_string_text_field() {
    for text in [json!(1), json!(null)] {
        let (status, body) =
            call(&app(), check_request(&json!({ "text": text }).to_string())).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(body, json!({ "error": "text must be a string" }));
    }
}

#[tokio::test]
async fn check_rejects_a_non_boolean_suggestions_field() {
    let (status, body) = call(
        &app(),
        check_request(&json!({ "text": WORD, "suggestions": "false" }).to_string()),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body, json!({ "error": "suggestions must be a boolean" }));
}

#[tokio::test]
async fn suggest_rejects_a_missing_word() {
    let app = app();
    for path in ["/api/suggest", "/api/suggest?word="] {
        let (status, body) = call(
            &app,
            Request::builder().uri(path).body(Body::empty()).unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(body, json!({ "error": "word is required" }));
    }
}

#[tokio::test]
async fn check_rejects_an_out_of_range_limit() {
    for limit in [json!(0), json!(21), json!(1.5), json!("5")] {
        let (status, body) = call(
            &app(),
            check_request(&json!({ "text": WORD, "limit": limit }).to_string()),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(
            body,
            json!({ "error": "limit must be an integer from 1 to 20" })
        );
    }
}

#[tokio::test]
async fn suggest_rejects_an_out_of_range_limit() {
    let app = app();
    for limit in ["0", "21", "1.5"] {
        let (status, body) = call(
            &app,
            Request::builder()
                .uri(suggest_uri(WORD, Some(limit)))
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(
            body,
            json!({ "error": "limit must be an integer from 1 to 20" })
        );
    }
}

#[tokio::test]
async fn check_rejects_text_longer_than_100000_characters() {
    let (status, body) = call(
        &app(),
        check_request(&json!({ "text": "a".repeat(100_001) }).to_string()),
    )
    .await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(
        body,
        json!({ "error": "text must be at most 100000 characters" })
    );
}

#[tokio::test]
async fn check_accepts_text_of_100000_characters() {
    let (status, body) = call(
        &app(),
        check_request(&json!({ "text": "a".repeat(100_000) }).to_string()),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, json!({ "misspellings": [] }));
}

#[tokio::test]
async fn check_accepts_the_limit_boundaries() {
    let end = WORD.encode_utf16().count();
    for limit in [1, 20] {
        let (status, body) = call(
            &app(),
            check_request(&json!({ "text": WORD, "limit": limit }).to_string()),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(
            body,
            json!({
                "misspellings": [{
                    "word": WORD,
                    "start": 0,
                    "end": end,
                    "suggestions": ["বাংলাদেশ"]
                }]
            })
        );
    }
}

#[tokio::test]
async fn check_strict_flags_a_variant_and_rejects_a_non_boolean() {
    let app = strict_app();
    let (status, body) = call(&app, check_request(&json!({ "text": "ক্যালকাটা" }).to_string())).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["misspellings"][0]["word"], json!("ক্যালকাটা"));

    let (status, body) = call(
        &app,
        check_request(&json!({ "text": "ক্যালকাটা", "strict": true }).to_string()),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["misspellings"][0]["word"], json!("ক্যালকাটা"));
    assert_eq!(body["misspellings"][0]["suggestions"][0], json!("কলকাতা"));

    let (status, body) = call(
        &app,
        check_request(&json!({ "text": "ক্যালকাটা", "strict": false }).to_string()),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, json!({ "misspellings": [] }));

    let (status, body) = call(
        &app,
        check_request(&json!({ "text": "ক্যালকাটা", "strict": "true" }).to_string()),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body, json!({ "error": "strict must be a boolean" }));
}

#[tokio::test]
async fn suggest_strict_is_a_boolean_query() {
    let app = strict_app();
    let (status, body) = call(
        &app,
        Request::builder()
            .uri(suggest_uri("ক্যালকাটা", None))
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["correct"], json!(false));

    let (status, body) = call(
        &app,
        Request::builder()
            .uri(format!("{}&strict=false", suggest_uri("ক্যালকাটা", None)))
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["correct"], json!(true));
    assert_eq!(body["suggestions"], json!([]));

    let (status, body) = call(
        &app,
        Request::builder()
            .uri(format!("{}&strict=true", suggest_uri("ক্যালকাটা", None)))
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["correct"], json!(false));
    assert_eq!(body["suggestions"][0], json!("কলকাতা"));

    let (status, body) = call(
        &app,
        Request::builder()
            .uri(format!("{}&strict=yes", suggest_uri("ক্যালকাটা", None)))
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body, json!({ "error": "strict must be a boolean" }));
}

#[tokio::test]
async fn cors_defaults_to_localhost_and_an_allowlist_replaces_it() {
    let app = app();
    assert_eq!(
        allowed_origin(&app, "http://localhost:3000")
            .await
            .as_deref(),
        Some("http://localhost:3000")
    );
    assert_eq!(
        allowed_origin(&app, "http://127.0.0.1:8787")
            .await
            .as_deref(),
        Some("http://127.0.0.1:8787")
    );
    assert_eq!(allowed_origin(&app, "https://hoppscotch.io").await, None);

    let listed = configured(ServerConfig {
        cors: super::guard::CorsPolicy::Allowlist(vec![axum::http::HeaderValue::from_static(
            "https://app.example.com",
        )]),
        ..ServerConfig::default()
    });
    assert_eq!(
        allowed_origin(&listed, "https://app.example.com")
            .await
            .as_deref(),
        Some("https://app.example.com")
    );
    assert_eq!(allowed_origin(&listed, "http://localhost:3000").await, None);
}

async fn allowed_origin(app: &Router, origin: &'static str) -> Option<String> {
    let response = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/health")
                .header(header::ORIGIN, origin)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    response
        .headers()
        .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned)
}

#[tokio::test]
async fn check_rejects_a_body_larger_than_the_configured_limit() {
    let body = r#"{"text":""}"#;
    assert_eq!(body.len(), 11);
    let (status, json_body) = call(
        &configured(ServerConfig {
            max_body_bytes: body.len(),
            ..ServerConfig::default()
        }),
        check_request(body),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(json_body, json!({ "misspellings": [] }));

    let (status, json_body) = call(
        &configured(ServerConfig {
            max_body_bytes: body.len() - 1,
            ..ServerConfig::default()
        }),
        check_request(body),
    )
    .await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(
        json_body,
        json!({ "error": "request body must be at most 10 bytes" })
    );
}

#[tokio::test]
async fn suggest_rejects_a_word_longer_than_1000_characters() {
    let (status, body) = call(
        &app(),
        Request::builder()
            .uri(suggest_uri(&"a".repeat(1_001), None))
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        body,
        json!({ "error": "word must be at most 1000 characters" })
    );
}

#[tokio::test]
async fn rate_limit_ignores_forwarded_for_unless_the_proxy_is_trusted() {
    let tight = ServerConfig {
        rate_limit_requests: 1,
        ..ServerConfig::default()
    };
    let app = configured(tight);
    let first = check_request(&json!({ "text": "" }).to_string());
    let mut second = check_request(&json!({ "text": "" }).to_string());
    second.headers_mut().insert(
        "x-forwarded-for",
        axum::http::HeaderValue::from_static("203.0.113.9"),
    );
    let (status, _) = call(&app, first).await;
    assert_eq!(status, StatusCode::OK);
    let (status, body) = call(&app, second).await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(body, json!({ "error": "rate limit exceeded" }));

    let trusted = configured(ServerConfig {
        rate_limit_requests: 1,
        trust_proxy: true,
        ..ServerConfig::default()
    });
    let mut from_a = check_request(&json!({ "text": "" }).to_string());
    from_a.headers_mut().insert(
        "x-forwarded-for",
        axum::http::HeaderValue::from_static("9.9.9.9, 203.0.113.1"),
    );
    let mut from_a_again = check_request(&json!({ "text": "" }).to_string());
    from_a_again.headers_mut().insert(
        "x-forwarded-for",
        axum::http::HeaderValue::from_static("203.0.113.1"),
    );
    let mut from_b = check_request(&json!({ "text": "" }).to_string());
    from_b.headers_mut().insert(
        "x-forwarded-for",
        axum::http::HeaderValue::from_static("203.0.113.2"),
    );
    assert_eq!(call(&trusted, from_a).await.0, StatusCode::OK);
    assert_eq!(
        call(&trusted, from_a_again).await.0,
        StatusCode::TOO_MANY_REQUESTS
    );
    assert_eq!(call(&trusted, from_b).await.0, StatusCode::OK);
}

#[tokio::test]
async fn rate_limit_uses_the_socket_peer_and_does_not_meter_health() {
    let app = configured(ServerConfig {
        rate_limit_requests: 1,
        ..ServerConfig::default()
    });
    for _ in 0..3 {
        let (status, _) = call(
            &app,
            Request::builder()
                .uri("/health")
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
    }

    let peer_a = with_peer(
        check_request(&json!({ "text": "" }).to_string()),
        [203, 0, 113, 5],
    );
    let peer_a_again = with_peer(
        check_request(&json!({ "text": "" }).to_string()),
        [203, 0, 113, 5],
    );
    let mut spoofed = with_peer(
        check_request(&json!({ "text": "" }).to_string()),
        [203, 0, 113, 5],
    );
    spoofed.headers_mut().insert(
        "x-forwarded-for",
        axum::http::HeaderValue::from_static("198.51.100.20"),
    );
    let peer_b = with_peer(
        check_request(&json!({ "text": "" }).to_string()),
        [203, 0, 113, 6],
    );
    assert_eq!(call(&app, peer_a).await.0, StatusCode::OK);
    let limited = app.clone().oneshot(peer_a_again).await.unwrap();
    assert_eq!(limited.status(), StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(
        limited
            .headers()
            .get(header::RETRY_AFTER)
            .and_then(|value| value.to_str().ok()),
        Some("60")
    );
    assert_eq!(call(&app, spoofed).await.0, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(call(&app, peer_b).await.0, StatusCode::OK);
}

fn with_peer(mut request: Request<Body>, ip: [u8; 4]) -> Request<Body> {
    request
        .extensions_mut()
        .insert(ConnectInfo(SocketAddr::from((ip, 9))));
    request
}

#[tokio::test]
async fn a_slow_handler_returns_a_json_timeout() {
    let app = Router::new()
        .route(
            "/slow",
            axum::routing::get(|| async {
                tokio::time::sleep(Duration::from_secs(2)).await;
            }),
        )
        .layer(middleware::from_fn(|req, next| {
            apply_timeout(req, next, Duration::from_millis(30))
        }));
    let (status, body) = call(
        &app,
        Request::builder().uri("/slow").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(status, StatusCode::REQUEST_TIMEOUT);
    assert_eq!(body, json!({ "error": "request timed out" }));
}

fn with_header(
    mut request: Request<Body>,
    name: &'static str,
    value: &'static str,
) -> Request<Body> {
    request
        .headers_mut()
        .insert(name, axum::http::HeaderValue::from_static(value));
    request
}

fn header_str<'a>(response: &'a axum::response::Response, name: &str) -> Option<&'a str> {
    response
        .headers()
        .get(name)
        .and_then(|value| value.to_str().ok())
}

async fn json_of(response: axum::response::Response) -> Value {
    let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
async fn public_cors_allows_any_origin_without_credentials_and_only_used_methods() {
    let app = configured(ServerConfig {
        cors: super::guard::CorsPolicy::Public,
        ..ServerConfig::default()
    });
    assert_eq!(
        allowed_origin(&app, "https://someone-elses-site.example")
            .await
            .as_deref(),
        Some("*")
    );
    let preflight = app
        .clone()
        .oneshot(
            Request::builder()
                .method("OPTIONS")
                .uri("/api/check")
                .header(header::ORIGIN, "https://someone-elses-site.example")
                .header(header::ACCESS_CONTROL_REQUEST_METHOD, "POST")
                .header(header::ACCESS_CONTROL_REQUEST_HEADERS, "content-type")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert!(preflight.status().is_success());
    assert_eq!(
        header_str(&preflight, "access-control-allow-origin"),
        Some("*")
    );
    assert_eq!(
        header_str(&preflight, "access-control-allow-credentials"),
        None
    );
    let methods = header_str(&preflight, "access-control-allow-methods").unwrap();
    for method in ["GET", "HEAD", "POST", "OPTIONS"] {
        assert!(methods.contains(method), "{methods}");
    }
    for method in ["PUT", "DELETE", "PATCH"] {
        assert!(!methods.contains(method), "{methods}");
    }
    assert_eq!(
        header_str(&preflight, "access-control-max-age"),
        Some("86400")
    );

    let response = app
        .clone()
        .oneshot(with_header(
            check_request(&json!({ "text": TEXT }).to_string()),
            "origin",
            "https://someone-elses-site.example",
        ))
        .await
        .unwrap();
    assert_eq!(
        header_str(&response, "access-control-allow-origin"),
        Some("*")
    );
    let exposed = header_str(&response, "access-control-expose-headers")
        .unwrap()
        .to_ascii_lowercase();
    for name in ["ratelimit", "ratelimit-policy", "retry-after"] {
        assert!(
            exposed.split(',').any(|item| item.trim() == name),
            "{exposed}"
        );
    }
}

#[tokio::test]
async fn rate_limit_headers_are_sent_on_success_and_on_429() {
    let app = configured(ServerConfig {
        rate_limit_requests: 2,
        daily_limit: 100,
        ..ServerConfig::default()
    });
    let ok = app
        .clone()
        .oneshot(check_request(&json!({ "text": "" }).to_string()))
        .await
        .unwrap();
    assert_eq!(ok.status(), StatusCode::OK);
    assert_eq!(
        header_str(&ok, "ratelimit-policy"),
        Some("\"burst\";q=2;w=60, \"daily\";q=100;w=86400")
    );
    assert_eq!(
        header_str(&ok, "ratelimit"),
        Some("\"burst\";a=1;w=60, \"daily\";a=99;w=86400")
    );
    assert_eq!(header_str(&ok, "retry-after"), None);

    let health = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/health")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(header_str(&health, "ratelimit"), None);

    let _ = app
        .clone()
        .oneshot(check_request(&json!({ "text": "" }).to_string()))
        .await
        .unwrap();
    let limited = app
        .clone()
        .oneshot(check_request(&json!({ "text": "" }).to_string()))
        .await
        .unwrap();
    assert_eq!(limited.status(), StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(header_str(&limited, "retry-after"), Some("60"));
    assert_eq!(
        header_str(&limited, "ratelimit"),
        Some("\"burst\";a=0;w=60, \"daily\";a=98;w=86400")
    );
    assert!(header_str(&limited, "ratelimit-policy").is_some());
    assert_eq!(
        json_of(limited).await,
        json!({ "error": "rate limit exceeded" })
    );
}

#[tokio::test]
async fn the_daily_quota_returns_429_with_its_own_message() {
    let app = configured(ServerConfig {
        rate_limit_requests: 0,
        daily_limit: 1,
        ..ServerConfig::default()
    });
    assert_eq!(
        call(&app, check_request(&json!({ "text": "" }).to_string()))
            .await
            .0,
        StatusCode::OK
    );
    let limited = app
        .clone()
        .oneshot(check_request(&json!({ "text": "" }).to_string()))
        .await
        .unwrap();
    assert_eq!(limited.status(), StatusCode::TOO_MANY_REQUESTS);
    let retry: u64 = header_str(&limited, "retry-after")
        .unwrap()
        .parse()
        .unwrap();
    assert!((86_390..=86_400).contains(&retry), "{retry}");
    assert_eq!(
        header_str(&limited, "ratelimit-policy"),
        Some("\"daily\";q=1;w=86400")
    );
    assert_eq!(
        json_of(limited).await,
        json!({ "error": "daily quota exceeded" })
    );
}

#[tokio::test]
async fn the_client_ip_header_separates_users_behind_one_proxy_address() {
    let app = configured(ServerConfig {
        rate_limit_requests: 1,
        trust_proxy: true,
        client_ip_header: Some(axum::http::HeaderName::from_static("cf-connecting-ip")),
        ..ServerConfig::default()
    });
    let from = |client: &'static str| {
        with_header(
            with_header(
                check_request(&json!({ "text": "" }).to_string()),
                "x-forwarded-for",
                "172.71.0.9",
            ),
            "cf-connecting-ip",
            client,
        )
    };
    assert_eq!(call(&app, from("203.0.113.1")).await.0, StatusCode::OK);
    assert_eq!(call(&app, from("203.0.113.2")).await.0, StatusCode::OK);
    assert_eq!(
        call(&app, from("203.0.113.1")).await.0,
        StatusCode::TOO_MANY_REQUESTS
    );

    let shared = configured(ServerConfig {
        rate_limit_requests: 1,
        trust_proxy: true,
        ..ServerConfig::default()
    });
    assert_eq!(call(&shared, from("203.0.113.1")).await.0, StatusCode::OK);
    assert_eq!(
        call(&shared, from("203.0.113.2")).await.0,
        StatusCode::TOO_MANY_REQUESTS
    );
}

fn state(max_concurrency: usize, queue_timeout: Duration) -> super::AppState {
    let checker = SpellChecker::new(AFF, DIC).expect("sample dictionary");
    super::AppState {
        checker: Arc::new(checker),
        max_body_bytes: 1024 * 1024,
        max_text_length: 100_000,
        request_timeout: Duration::from_secs(30),
        work: Arc::new(tokio::sync::Semaphore::new(max_concurrency)),
        queue_timeout,
    }
}

fn suggest_query(word: &str) -> axum::extract::Query<super::SuggestQuery> {
    axum::extract::Query(super::SuggestQuery {
        word: Some(word.to_string()),
        limit: None,
        strict: None,
    })
}

#[tokio::test]
async fn heavy_work_past_the_concurrency_cap_gets_503_after_the_queue_timeout() {
    let state = state(1, Duration::from_millis(20));
    let held = Arc::clone(&state.work).acquire_owned().await.unwrap();
    let body = |value: Value| axum::body::Bytes::from(value.to_string());

    let busy = super::check(State(state.clone()), Ok(body(json!({ "text": TEXT })))).await;
    assert_eq!(busy.status(), StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(header_str(&busy, "retry-after"), Some("1"));
    assert_eq!(json_of(busy).await, json!({ "error": "server busy" }));
    let busy = super::suggest(State(state.clone()), suggest_query(WORD)).await;
    assert_eq!(busy.status(), StatusCode::SERVICE_UNAVAILABLE);

    let cheap = json!({ "text": TEXT, "suggestions": false });
    let response = super::check(State(state.clone()), Ok(body(cheap))).await;
    assert_eq!(response.status(), StatusCode::OK);
    let response = super::suggest(State(state.clone()), suggest_query("বাংলাদেশ")).await;
    assert_eq!(response.status(), StatusCode::OK);

    drop(held);
    let response = super::check(State(state), Ok(body(json!({ "text": TEXT })))).await;
    assert_eq!(response.status(), StatusCode::OK);
}

#[tokio::test]
async fn a_client_concurrency_cap_rejects_a_second_request_in_flight() {
    let config = ServerConfig {
        client_concurrency: 1,
        ..ServerConfig::default()
    };
    let limiter = config.rate_limiter();
    let identity = config.client_identity();
    let app = Router::new()
        .route(
            "/api/slow",
            axum::routing::get(|| async {
                tokio::time::sleep(Duration::from_millis(200)).await;
                "done"
            }),
        )
        .layer(middleware::from_fn(move |req, next| {
            let limiter = limiter.clone();
            let identity = identity.clone();
            async move { super::rate_limit(req, next, &limiter, &identity).await }
        }));
    let slow = || {
        Request::builder()
            .uri("/api/slow")
            .body(Body::empty())
            .unwrap()
    };
    let first = tokio::spawn(app.clone().oneshot(slow()));
    tokio::time::sleep(Duration::from_millis(50)).await;
    let second = app.clone().oneshot(slow()).await.unwrap();
    assert_eq!(second.status(), StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(header_str(&second, "retry-after"), Some("1"));
    assert_eq!(
        json_of(second).await,
        json!({ "error": "too many concurrent requests" })
    );
    assert_eq!(first.await.unwrap().unwrap().status(), StatusCode::OK);
    assert_eq!(app.oneshot(slow()).await.unwrap().status(), StatusCode::OK);
}

#[tokio::test]
async fn the_text_cap_is_configurable() {
    let app = configured(ServerConfig {
        max_text_length: 10,
        ..ServerConfig::default()
    });
    let ten = json!({ "text": "a".repeat(10) }).to_string();
    assert_eq!(call(&app, check_request(&ten)).await.0, StatusCode::OK);
    let eleven = json!({ "text": "a".repeat(11) }).to_string();
    let (status, body) = call(&app, check_request(&eleven)).await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(
        body,
        json!({ "error": "text must be at most 10 characters" })
    );
}

#[test]
fn suggestions_stop_at_the_deadline_and_repeats_are_reused() {
    let checker = SpellChecker::new(AFF, DIC).expect("sample dictionary");
    let text = format!("{WORD} ঢাকা {WORD}");
    let past = std::time::Instant::now();
    assert!(super::misspellings_for(&checker, &text, true, 5, false, past).is_none());
    let without = super::misspellings_for(&checker, &text, false, 5, false, past).unwrap();
    assert_eq!(without.len(), 2);

    let later = std::time::Instant::now() + Duration::from_secs(30);
    let found = super::misspellings_for(&checker, &text, true, 5, false, later).unwrap();
    assert_eq!(found.len(), 2);
    for misspelling in &found {
        assert_eq!(
            misspelling.suggestions.as_deref(),
            Some(&["বাংলাদেশ".to_string()][..])
        );
    }
    assert_ne!(found[0].start, found[1].start);
}

async fn get(app: &Router, uri: &str) -> axum::response::Response {
    app.clone()
        .oneshot(Request::builder().uri(uri).body(Body::empty()).unwrap())
        .await
        .unwrap()
}

#[tokio::test]
async fn the_openapi_document_lists_every_route_and_the_limits() {
    let app = configured(ServerConfig {
        rate_limit_requests: 30,
        daily_limit: 3000,
        max_text_length: 20_000,
        ..ServerConfig::default()
    });
    let response = get(&app, "/openapi.json").await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        header_str(&response, "content-type"),
        Some("application/json")
    );
    let spec = json_of(response).await;

    assert_eq!(spec["openapi"], json!("3.1.0"));
    assert_eq!(spec["info"]["title"], json!("Bengali Spell Checker API"));
    assert_eq!(spec["info"]["version"], json!(env!("CARGO_PKG_VERSION")));
    assert_eq!(spec["info"]["license"]["identifier"], json!("GPL-3.0-only"));
    assert_eq!(
        spec["externalDocs"]["url"],
        json!("https://github.com/habibium/bengali-spell-checker")
    );
    assert_eq!(
        spec["servers"],
        json!([{ "url": "/", "description": "This server" }])
    );
    let description = spec["info"]["description"].as_str().unwrap();
    assert!(
        description.contains("30 requests per 60 seconds"),
        "{description}"
    );
    assert!(
        description.contains("3000 requests per 24 hours"),
        "{description}"
    );

    let mut paths: Vec<&str> = spec["paths"]
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    paths.sort_unstable();
    assert_eq!(
        paths,
        ["/api/check", "/api/health", "/api/suggest", "/health"]
    );
    for (path, method) in [("/api/check", "post"), ("/api/suggest", "get")] {
        let responses = &spec["paths"][path][method]["responses"];
        for status in ["200", "400", "408", "429", "503"] {
            assert!(responses.get(status).is_some(), "{path} {status}");
        }
        assert_eq!(
            responses["200"]["headers"]["RateLimit"]["$ref"],
            json!("#/components/headers/RateLimit")
        );
    }
    assert!(
        spec["paths"]["/health"]["get"]["responses"]
            .get("429")
            .is_none()
    );
    let components = &spec["components"];
    assert!(components["headers"]["Retry-After"].is_object());
    assert!(components["responses"]["TooManyRequests"]["headers"]["Retry-After"].is_object());
    assert!(components["responses"]["ServerBusy"]["headers"]["Retry-After"].is_object());
    assert_eq!(
        components["schemas"]["CheckRequest"]["properties"]["text"]["maxLength"],
        json!(20_000)
    );
    assert_eq!(
        spec["paths"]["/api/check"]["post"]["responses"]["413"]["content"]["application/json"]["example"],
        json!({ "error": "text must be at most 20000 characters" })
    );

    let example = components["schemas"]["CheckRequest"]["example"].to_string();
    let (status, body) = call(&app, check_request(&example)).await;
    assert_eq!(status, StatusCode::OK);
    assert!(body["misspellings"].is_array());
}

#[tokio::test]
async fn a_public_url_becomes_the_only_server() {
    let app = configured(ServerConfig {
        public_url: Some("https://bnspell-api.habibium.com".to_string()),
        ..ServerConfig::default()
    });
    let spec = json_of(get(&app, "/openapi.json").await).await;
    assert_eq!(
        spec["servers"],
        json!([{ "url": "https://bnspell-api.habibium.com" }])
    );
}

#[tokio::test]
async fn docs_serve_the_pinned_scalar_page() {
    let response = get(&app(), "/docs").await;
    assert_eq!(response.status(), StatusCode::OK);
    assert!(
        header_str(&response, "content-type")
            .unwrap()
            .starts_with("text/html")
    );
    let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let html = std::str::from_utf8(&bytes).unwrap();
    assert!(html.starts_with("<!doctype html>"));
    assert!(html.contains("<title>Bengali Spell Checker API</title>"));
    assert!(html.contains("@scalar/api-reference@1.87.0/"));
    assert!(html.contains("integrity=\"sha384-"));
    assert!(html.contains("url: \"openapi.json\""));
    assert!(html.contains("showDeveloperTools: \"never\""));
}

#[tokio::test]
async fn docs_and_the_spec_skip_the_limiter_and_honour_public_cors() {
    let app = configured(ServerConfig {
        rate_limit_requests: 1,
        daily_limit: 1,
        cors: super::guard::CorsPolicy::Public,
        ..ServerConfig::default()
    });
    for _ in 0..3 {
        for uri in ["/docs", "/openapi.json"] {
            let response = app
                .clone()
                .oneshot(with_header(
                    Request::builder().uri(uri).body(Body::empty()).unwrap(),
                    "origin",
                    "https://someone-elses-site.example",
                ))
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::OK, "{uri}");
            assert_eq!(header_str(&response, "ratelimit"), None, "{uri}");
            assert_eq!(
                header_str(&response, "access-control-allow-origin"),
                Some("*"),
                "{uri}"
            );
        }
    }
}
