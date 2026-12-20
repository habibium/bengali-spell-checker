mod dict;
mod docs;
mod guard;
mod limit;

use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::Json;
use axum::Router;
use axum::body::Bytes;
use axum::extract::connect_info::ConnectInfo;
use axum::extract::rejection::{BytesRejection, FailedToBufferBody};
use axum::extract::{DefaultBodyLimit, Query, Request, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::get;
use bengali_spell_checker::SpellChecker;
use serde::Deserialize;
use serde::Serialize;
use serde_json::{Map, Number, Value};
use tokio::sync::{OwnedSemaphorePermit, Semaphore};
use tower_http::trace::{DefaultMakeSpan, DefaultOnResponse, TraceLayer};
use tracing::Level;
use utoipa::{IntoParams, OpenApi, ToSchema};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

pub use dict::load_checker;
use guard::ClientIdentity;
pub use guard::ServerConfig;
use limit::RateLimiter;

const MAX_WORD_UTF16: usize = 1_000;
const DEFAULT_LIMIT: usize = 5;
const BLOCKING_CHARS: usize = 10_000;
const LIMIT_ERROR: &str = "limit must be an integer from 1 to 20";
const UNMETERED: [&str; 4] = ["/health", "/api/health", "/docs", "/openapi.json"];

pub struct Config {
    pub host: String,
    pub port: u16,
    /// `None` means the embedded dictionary.
    pub dict: Option<std::path::PathBuf>,
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        Ok(Self {
            host: host_from_env()?,
            port: port_from_env()?,
            dict: dict::dict_dir()?,
        })
    }
}

pub fn router(checker: Arc<SpellChecker>) -> Router {
    router_with(checker, ServerConfig::default())
}

pub fn router_with(checker: Arc<SpellChecker>, server: ServerConfig) -> Router {
    let timeout = server.request_timeout;
    let limiter = server.rate_limiter();
    let identity = server.client_identity();
    let max_body_bytes = server.max_body_bytes;
    let (routes, mut spec) = OpenApiRouter::with_openapi(docs::ApiDoc::openapi())
        .routes(routes!(health))
        .routes(routes!(api_health))
        .routes(routes!(check))
        .routes(routes!(suggest))
        .split_for_parts();
    docs::finish(&mut spec, &server);
    let spec = Bytes::from(spec.to_json().expect("the OpenAPI document serializes"));
    routes
        .route(
            "/openapi.json",
            get(move || async move { ([(header::CONTENT_TYPE, "application/json")], spec) }),
        )
        .route("/docs", get(|| async { Html(docs::DOCS_HTML) }))
        .layer(DefaultBodyLimit::max(max_body_bytes))
        .layer(middleware::from_fn(move |req: Request, next: Next| {
            let timeout = timeout;
            async move { apply_timeout(req, next, timeout).await }
        }))
        .layer(middleware::from_fn(move |req: Request, next: Next| {
            let limiter = limiter.clone();
            let identity = identity.clone();
            async move { rate_limit(req, next, &limiter, &identity).await }
        }))
        .layer(server.cors_layer())
        .layer(
            TraceLayer::new_for_http()
                .make_span_with(DefaultMakeSpan::new().level(Level::INFO))
                .on_request(())
                .on_response(DefaultOnResponse::new().level(Level::INFO))
                .on_body_chunk(())
                .on_eos(())
                .on_failure(()),
        )
        .with_state(AppState {
            checker,
            max_body_bytes,
            max_text_length: server.max_text_length,
            request_timeout: timeout,
            work: Arc::new(Semaphore::new(server.max_concurrency)),
            queue_timeout: server.queue_timeout,
        })
}

async fn rate_limit(
    req: Request,
    next: Next,
    limiter: &RateLimiter,
    identity: &ClientIdentity,
) -> Response {
    let path = req.uri().path();
    if limiter.is_unlimited() || UNMETERED.contains(&path) {
        return next.run(req).await;
    }
    let peer = req
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|info| info.0.ip());
    let key = identity.key(req.headers(), peer);
    match limiter.admit(&key) {
        Ok(admitted) => {
            let mut response = next.run(req).await;
            limiter.write_headers(&admitted.usage, response.headers_mut());
            response
        }
        Err(rejected) => {
            let mut response = error(StatusCode::TOO_MANY_REQUESTS, rejected.reason.message());
            limiter.write_headers(&rejected.usage, response.headers_mut());
            response
                .headers_mut()
                .insert(header::RETRY_AFTER, HeaderValue::from(rejected.retry_after));
            response
        }
    }
}

async fn apply_timeout(req: Request, next: Next, timeout: Duration) -> Response {
    match tokio::time::timeout(timeout, next.run(req)).await {
        Ok(response) => response,
        Err(_) => timed_out(),
    }
}

fn timed_out() -> Response {
    error(StatusCode::REQUEST_TIMEOUT, "request timed out")
}

#[derive(Clone)]
struct AppState {
    checker: Arc<SpellChecker>,
    max_body_bytes: usize,
    max_text_length: usize,
    request_timeout: Duration,
    /// Caps CPU-heavy work across all clients; excess waits `queue_timeout`, then 503.
    work: Arc<Semaphore>,
    queue_timeout: Duration,
}

impl AppState {
    /// The permit moves into the blocking closure so it stays held until the
    /// work stops, even when the timeout drops the request future first.
    async fn run_heavy<T, F>(&self, work: F) -> Result<T, WorkError>
    where
        T: Send + 'static,
        F: FnOnce() -> T + Send + 'static,
    {
        let permit = self.acquire().await?;
        tokio::task::spawn_blocking(move || {
            let _permit = permit;
            work()
        })
        .await
        .map_err(|_| WorkError::Failed)
    }

    async fn acquire(&self) -> Result<OwnedSemaphorePermit, WorkError> {
        let permit =
            tokio::time::timeout(self.queue_timeout, Arc::clone(&self.work).acquire_owned()).await;
        match permit {
            Ok(Ok(permit)) => Ok(permit),
            _ => Err(WorkError::Busy),
        }
    }
}

enum WorkError {
    Busy,
    Failed,
}

impl IntoResponse for WorkError {
    fn into_response(self) -> Response {
        match self {
            Self::Busy => {
                let mut response = error(StatusCode::SERVICE_UNAVAILABLE, "server busy");
                response
                    .headers_mut()
                    .insert(header::RETRY_AFTER, HeaderValue::from(1u32));
                response
            }
            Self::Failed => error(StatusCode::INTERNAL_SERVER_ERROR, "internal error"),
        }
    }
}

#[derive(Serialize, ToSchema)]
#[schema(example = json!({ "ready": true }))]
struct Health {
    /// Always `true`: the dictionary loads before the socket opens.
    ready: bool,
}

/// Every error has this shape.
#[derive(Serialize, ToSchema)]
#[schema(example = json!({ "error": "text must be a string" }))]
struct ErrorBody {
    error: String,
}

#[derive(ToSchema)]
#[schema(example = json!({ "text": "ঢাকা শহরে বাংলাদেস।", "suggestions": true, "strict": true, "limit": 5 }))]
#[expect(
    dead_code,
    reason = "schema only; check parses the body by hand to name the bad field"
)]
struct CheckRequest {
    /// The text to check, in UTF-16 code units as JavaScript counts them.
    text: String,
    /// Return suggestions for each misspelling.
    #[schema(required = false, default = true)]
    suggestions: bool,
    /// Flag widely used variants and suggest the Bangla Academy form first. `false` accepts them.
    #[schema(required = false, default = true)]
    strict: bool,
    /// Suggestions per misspelling.
    #[schema(required = false, default = 5, minimum = 1, maximum = 20)]
    limit: u8,
}

#[derive(Serialize, ToSchema)]
#[schema(example = json!({
    "misspellings": [{ "word": "বাংলাদেস", "start": 10, "end": 18, "suggestions": ["বাংলাদেশ", "বাংলাদের"] }]
}))]
struct CheckResponse {
    /// In text order. A word misspelled twice appears twice.
    misspellings: Vec<Misspelling>,
}

#[derive(Serialize, ToSchema)]
struct Misspelling {
    #[schema(example = "বাংলাদেস")]
    word: String,
    /// UTF-16 offset of the first code unit.
    #[schema(example = 10)]
    start: usize,
    /// UTF-16 offset one past the last code unit.
    #[schema(example = 18)]
    end: usize,
    /// Best first. Omitted when the request set `"suggestions": false`.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(value_type = Vec<String>, required = false, example = json!(["বাংলাদেশ", "বাংলাদের"]))]
    suggestions: Option<Vec<String>>,
}

#[derive(Serialize, ToSchema)]
#[schema(example = json!({ "word": "জানুয়ারী", "correct": false, "suggestions": ["জানুয়ারি"] }))]
struct SuggestResponse {
    word: String,
    correct: bool,
    /// Empty when `correct` is `true`.
    suggestions: Vec<String>,
}

#[derive(Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
struct SuggestQuery {
    /// The word to look up, at most 1000 UTF-16 code units.
    #[param(value_type = String, required = true, min_length = 1, max_length = 1000, example = "জানুয়ারী")]
    word: Option<String>,
    /// Suggestions to return.
    #[param(value_type = u8, required = false, minimum = 1, maximum = 20, default = 5)]
    limit: Option<String>,
    /// `true` flags widely used variants and suggests the Bangla Academy form first. `false` accepts them.
    #[param(value_type = bool, required = false, default = true)]
    strict: Option<String>,
}

#[utoipa::path(
    get,
    path = "/health",
    tag = "health",
    summary = "Readiness",
    responses((status = OK, description = "The checker is loaded.", body = Health))
)]
async fn health() -> Json<Health> {
    Json(Health { ready: true })
}

#[utoipa::path(
    get,
    path = "/api/health",
    tag = "health",
    summary = "Readiness (under /api)",
    responses((status = OK, description = "The checker is loaded.", body = Health))
)]
async fn api_health() -> Json<Health> {
    health().await
}

#[utoipa::path(
    post,
    path = "/api/check",
    tag = "spelling",
    summary = "Find misspellings in text",
    description = "Returns each misspelled word with its UTF-16 offsets and, unless `suggestions` is `false`, up to `limit` suggestions. Suggestions cost far more than the check itself, so send `\"suggestions\": false` when you only need the underlines.",
    request_body(content = CheckRequest, content_type = "application/json"),
    responses(
        (status = OK, description = "The misspellings, possibly none.", body = CheckResponse),
        (status = BAD_REQUEST, description = "The body is not JSON, or a field has the wrong type or range.", body = ErrorBody,
            example = json!({ "error": "text must be a string" })),
        (status = PAYLOAD_TOO_LARGE, description = "`text` is longer than this server allows, or the body is larger than `BNSPELL_MAX_BODY_BYTES`.", body = ErrorBody,
            example = json!({ "error": "text must be at most 100000 characters" })),
    )
)]
async fn check(State(state): State<AppState>, body: Result<Bytes, BytesRejection>) -> Response {
    let body = match body {
        Ok(body) => body,
        Err(rejection) => return buffer_error(rejection, state.max_body_bytes),
    };
    let value: Value = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => return error(StatusCode::BAD_REQUEST, "Invalid JSON"),
    };
    let Some(body) = value.as_object() else {
        return error(StatusCode::BAD_REQUEST, "text must be a string");
    };
    let Some(text) = body.get("text").and_then(Value::as_str) else {
        return error(StatusCode::BAD_REQUEST, "text must be a string");
    };
    let lengths = text_lengths(text);
    // JavaScript `String.length` counts UTF-16 code units.
    if lengths.utf16 > state.max_text_length {
        return error(
            StatusCode::PAYLOAD_TOO_LARGE,
            format!("text must be at most {} characters", state.max_text_length),
        );
    }
    let include_suggestions = match body.get("suggestions") {
        None => true,
        Some(Value::Bool(value)) => *value,
        Some(_) => return error(StatusCode::BAD_REQUEST, "suggestions must be a boolean"),
    };
    let Ok(strict) = json_bool(body, "strict", true) else {
        return error(StatusCode::BAD_REQUEST, "strict must be a boolean");
    };
    let Ok(limit) = json_limit(body) else {
        return error(StatusCode::BAD_REQUEST, LIMIT_ERROR);
    };

    let deadline = Instant::now() + state.request_timeout;
    let misspellings = if include_suggestions || lengths.chars > BLOCKING_CHARS {
        let checker = Arc::clone(&state.checker);
        let text = text.to_owned();
        let work = move || {
            misspellings_for(
                &checker,
                &text,
                include_suggestions,
                limit,
                strict,
                deadline,
            )
        };
        match state.run_heavy(work).await {
            Ok(misspellings) => misspellings,
            Err(err) => return err.into_response(),
        }
    } else {
        misspellings_for(&state.checker, text, false, limit, strict, deadline)
    };
    match misspellings {
        Some(misspellings) => Json(CheckResponse { misspellings }).into_response(),
        None => timed_out(),
    }
}

#[utoipa::path(
    get,
    path = "/api/suggest",
    tag = "spelling",
    summary = "Check one word and suggest corrections",
    params(SuggestQuery),
    responses(
        (status = OK, description = "Whether the word is correct, and suggestions when it is not.", body = SuggestResponse),
        (status = BAD_REQUEST, description = "`word` is missing or empty, or `limit` or `strict` is invalid.", body = ErrorBody,
            example = json!({ "error": "word is required" })),
        (status = UNPROCESSABLE_ENTITY, description = "`word` is longer than 1000 UTF-16 code units.", body = ErrorBody,
            example = json!({ "error": "word must be at most 1000 characters" })),
    )
)]
async fn suggest(State(state): State<AppState>, Query(params): Query<SuggestQuery>) -> Response {
    let Some(word) = params.word.filter(|word| !word.is_empty()) else {
        return error(StatusCode::BAD_REQUEST, "word is required");
    };
    if text_lengths(&word).utf16 > MAX_WORD_UTF16 {
        return error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "word must be at most 1000 characters",
        );
    }
    let Ok(limit) = query_limit(params.limit.as_deref()) else {
        return error(StatusCode::BAD_REQUEST, LIMIT_ERROR);
    };
    let Ok(strict) = query_bool(params.strict.as_deref(), true) else {
        return error(StatusCode::BAD_REQUEST, "strict must be a boolean");
    };
    let correct = state.checker.correct_with(&word, strict);
    let suggestions = if correct {
        Vec::new()
    } else {
        let checker = Arc::clone(&state.checker);
        let misspelled = word.clone();
        let work = move || checker.suggest_with(&misspelled, limit, strict);
        match state.run_heavy(work).await {
            Ok(suggestions) => suggestions,
            Err(err) => return err.into_response(),
        }
    };
    Json(SuggestResponse {
        word,
        correct,
        suggestions,
    })
    .into_response()
}

/// `None` once `deadline` passes, so abandoned work stops between suggestions
/// instead of burning CPU after the client already got its timeout.
fn misspellings_for(
    checker: &SpellChecker,
    text: &str,
    include_suggestions: bool,
    limit: usize,
    strict: bool,
    deadline: Instant,
) -> Option<Vec<Misspelling>> {
    let mut seen: HashMap<String, Vec<String>> = HashMap::new();
    let mut misspellings = Vec::new();
    for token in checker.check_with(text, strict) {
        let suggestions = if !include_suggestions {
            None
        } else if let Some(known) = seen.get(&token.word) {
            Some(known.clone())
        } else {
            if Instant::now() >= deadline {
                return None;
            }
            let found = checker.suggest_with(&token.word, limit, strict);
            seen.insert(token.word.clone(), found.clone());
            Some(found)
        };
        misspellings.push(Misspelling {
            word: token.word,
            start: token.start_utf16,
            end: token.end_utf16,
            suggestions,
        });
    }
    Some(misspellings)
}

fn text_lengths(text: &str) -> TextLengths {
    let mut chars = 0;
    let mut utf16 = 0;
    for ch in text.chars() {
        chars += 1;
        utf16 += ch.len_utf16();
    }
    TextLengths { chars, utf16 }
}

struct TextLengths {
    chars: usize,
    utf16: usize,
}

fn json_bool(body: &Map<String, Value>, key: &str, default: bool) -> Result<bool, ()> {
    match body.get(key) {
        None => Ok(default),
        Some(Value::Bool(value)) => Ok(*value),
        Some(_) => Err(()),
    }
}

fn query_bool(value: Option<&str>, default: bool) -> Result<bool, ()> {
    match value {
        None => Ok(default),
        Some("true") => Ok(true),
        Some("false") => Ok(false),
        Some(_) => Err(()),
    }
}

fn json_limit(body: &Map<String, Value>) -> Result<usize, ()> {
    match body.get("limit") {
        None => Ok(DEFAULT_LIMIT),
        Some(Value::Number(number)) => integer_limit(number),
        Some(_) => Err(()),
    }
}

fn integer_limit(number: &Number) -> Result<usize, ()> {
    if let Some(value) = number.as_u64() {
        return limit_in_range(value);
    }
    let Some(value) = number.as_f64() else {
        return Err(());
    };
    if value.fract() == 0.0 && (1.0..=20.0).contains(&value) {
        Ok(value as usize)
    } else {
        Err(())
    }
}

fn query_limit(value: Option<&str>) -> Result<usize, ()> {
    let Some(value) = value else {
        return Ok(DEFAULT_LIMIT);
    };
    if value.is_empty() || !value.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err(());
    }
    let Ok(parsed) = value.parse::<u64>() else {
        return Err(());
    };
    limit_in_range(parsed)
}

fn limit_in_range(value: u64) -> Result<usize, ()> {
    if (1..=20).contains(&value) {
        Ok(value as usize)
    } else {
        Err(())
    }
}

fn buffer_error(rejection: BytesRejection, max_body_bytes: usize) -> Response {
    match rejection {
        BytesRejection::FailedToBufferBody(FailedToBufferBody::LengthLimitError(_)) => error(
            StatusCode::PAYLOAD_TOO_LARGE,
            format!("request body must be at most {max_body_bytes} bytes"),
        ),
        BytesRejection::FailedToBufferBody(FailedToBufferBody::UnknownBodyError(_)) => {
            error(StatusCode::BAD_REQUEST, "failed to read request body")
        }
        // axum marks the rejection enum non-exhaustive.
        _ => error(StatusCode::BAD_REQUEST, "failed to read request body"),
    }
}

fn error(status: StatusCode, message: impl Into<String>) -> Response {
    (
        status,
        Json(ErrorBody {
            error: message.into(),
        }),
    )
        .into_response()
}

fn host_from_env() -> Result<String, String> {
    match std::env::var("HOST") {
        Err(std::env::VarError::NotPresent) => Ok("0.0.0.0".to_string()),
        Err(std::env::VarError::NotUnicode(_)) => Err("HOST is not valid Unicode".to_string()),
        Ok(value) if value.is_empty() => Ok("0.0.0.0".to_string()),
        Ok(value) => Ok(value),
    }
}

fn port_from_env() -> Result<u16, String> {
    match std::env::var("PORT") {
        Err(std::env::VarError::NotPresent) => Ok(8787),
        Err(std::env::VarError::NotUnicode(_)) => Err("PORT is not valid Unicode".to_string()),
        Ok(value) => value
            .parse::<u16>()
            .map_err(|_| format!("invalid PORT: {value}")),
    }
}

#[cfg(test)]
mod tests;
