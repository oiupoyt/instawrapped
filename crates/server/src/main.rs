//! Static file server for instawrapped.
//!
//! It serves the built frontend and nothing else: there is no upload route,
//! only GET/HEAD are answered, no request is logged, and the Content Security
//! Policy stops the page from contacting any other origin. The export is
//! parsed by WASM in the user's browser and never reaches this process.

use std::net::SocketAddr;

use axum::Router;
use axum::body::Body;
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use rust_embed::RustEmbed;

#[derive(RustEmbed)]
#[folder = "../../web/dist"]
#[allow_missing = true]
struct Assets;

/// `connect-src 'self'` is needed to fetch the .wasm file; there is no
/// server endpoint that accepts data. `wasm-unsafe-eval` lets the worker
/// compile WASM without allowing JS `eval`. `style-src-attr` permits the
/// `style=""` attributes Svelte renders (sizes, delays); they cannot run
/// script or load anything, since every load directive is `'self'`.
const CSP: &str = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; \
worker-src 'self'; connect-src 'self'; style-src 'self'; \
style-src-attr 'unsafe-inline'; font-src 'self'; \
img-src 'self' blob: data:; manifest-src 'self'; base-uri 'none'; \
form-action 'none'; frame-ancestors 'none'";

fn security_headers(h: &mut HeaderMap) {
    let set = |h: &mut HeaderMap, k, v: &'static str| {
        h.insert(k, HeaderValue::from_static(v));
    };
    set(h, header::CONTENT_SECURITY_POLICY, CSP);
    set(h, header::REFERRER_POLICY, "no-referrer");
    set(h, header::X_CONTENT_TYPE_OPTIONS, "nosniff");
    set(h, header::X_FRAME_OPTIONS, "DENY");
    h.insert(
        "cross-origin-opener-policy",
        HeaderValue::from_static("same-origin"),
    );
    h.insert(
        "cross-origin-resource-policy",
        HeaderValue::from_static("same-origin"),
    );
    h.insert(
        "permissions-policy",
        HeaderValue::from_static(
            "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
        ),
    );
}

async fn serve(method: Method, uri: Uri) -> Response {
    let mut res = if method != Method::GET && method != Method::HEAD {
        let mut r = StatusCode::METHOD_NOT_ALLOWED.into_response();
        r.headers_mut()
            .insert(header::ALLOW, HeaderValue::from_static("GET, HEAD"));
        r
    } else {
        file(uri.path())
    };
    security_headers(res.headers_mut());
    res
}

fn file(path: &str) -> Response {
    let path = path.trim_start_matches('/');
    let path = if path.is_empty() { "index.html" } else { path };
    let Some(asset) = Assets::get(path) else {
        return (StatusCode::NOT_FOUND, "not found").into_response();
    };
    let mime = asset.metadata.mimetype();
    // Vite puts content-hashed files under assets/; everything else may change.
    let cache = if path.starts_with("assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };
    Response::builder()
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, cache)
        .body(Body::from(asset.data.into_owned()))
        .expect("static headers are valid")
}

fn app() -> Router {
    Router::new().fallback(serve)
}

#[tokio::main]
async fn main() {
    let addr: SocketAddr = std::env::args()
        .nth(1)
        .or_else(|| std::env::var("INSTAWRAPPED_ADDR").ok())
        .unwrap_or_else(|| "127.0.0.1:8080".into())
        .parse()
        .expect("address like 127.0.0.1:8080");
    if Assets::get("index.html").is_none() {
        eprintln!("warning: web/dist was empty at build time; run `make web` and rebuild");
    }
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .unwrap_or_else(|e| panic!("cannot bind {addr}: {e}"));
    println!("instawrapped on http://{addr}");
    axum::serve(listener, app())
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .expect("server error");
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::Request;
    use tower::ServiceExt;

    async fn send(method: &str, path: &str) -> Response {
        let req = Request::builder()
            .method(method)
            .uri(path)
            .body(Body::from("secret export bytes"))
            .unwrap();
        app().oneshot(req).await.unwrap()
    }

    #[tokio::test]
    async fn uploads_are_refused() {
        for m in ["POST", "PUT", "PATCH", "DELETE"] {
            let res = send(m, "/").await;
            assert_eq!(res.status(), StatusCode::METHOD_NOT_ALLOWED, "{m}");
            assert_eq!(res.headers()[header::ALLOW], "GET, HEAD");
        }
    }

    #[tokio::test]
    async fn every_response_carries_the_lockdown_headers() {
        for res in [send("GET", "/nope").await, send("POST", "/").await] {
            let csp = res.headers()[header::CONTENT_SECURITY_POLICY]
                .to_str()
                .unwrap();
            assert!(csp.contains("default-src 'none'"));
            assert!(csp.contains("connect-src 'self'"));
            assert!(
                csp.contains("style-src 'self';"),
                "no inline <style> elements"
            );
            assert!(!csp.contains("http"), "no external origins: {csp}");
            assert_eq!(res.headers()[header::REFERRER_POLICY], "no-referrer");
        }
    }

    #[tokio::test]
    async fn missing_files_are_404() {
        assert_eq!(
            send("GET", "/../Cargo.toml").await.status(),
            StatusCode::NOT_FOUND
        );
    }
}
