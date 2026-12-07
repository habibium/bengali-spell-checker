use std::net::SocketAddr;
use std::process::ExitCode;
use std::sync::Arc;
use std::time::Instant;

use bnspell_api::{Config, ServerConfig, load_checker, router_with};
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> ExitCode {
    init_tracing();
    match run().await {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            tracing::error!("{err}");
            ExitCode::from(1)
        }
    }
}

async fn run() -> Result<(), String> {
    let server = ServerConfig::from_env()?;
    let config = Config::from_env()?;
    let started = Instant::now();
    let checker = Arc::new(load_checker(config.dict.as_deref())?);
    let elapsed_ms = started.elapsed().as_secs_f64() * 1000.0;
    let dict = config
        .dict
        .as_deref()
        .map_or_else(|| "embedded".to_string(), |dir| dir.display().to_string());
    tracing::info!(elapsed_ms, dict = %dict, "dictionary loaded");

    let listener = TcpListener::bind((config.host.as_str(), config.port))
        .await
        .map_err(|err| format!("bind {}:{}: {err}", config.host, config.port))?;
    let addr = listener
        .local_addr()
        .map_err(|err| format!("local address: {err}"))?;
    tracing::info!("listening on http://{addr}");

    let app = router_with(checker, server).into_make_service_with_connect_info::<SocketAddr>();
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .map_err(|err| format!("server: {err}"))
}

fn init_tracing() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .init();
}

async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("install SIGINT handler");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("install SIGTERM handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        () = ctrl_c => {}
        () = terminate => {}
    }

    tracing::info!("shutting down");
}
