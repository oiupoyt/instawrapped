//! Static file server for instawrapped.
//!
//! It serves the built frontend and nothing else: there is no upload route,
//! only GET/HEAD are answered, no request is logged, and the Content Security
//! Policy stops the page from contacting any other origin. The export is
//! parsed by WASM in the user's browser and never reaches this process.

use std::borrow::Cow;
use std::net::SocketAddr;
use std::sync::Arc;

use axum::Router;
use axum::body::{Body, Bytes};
use axum::extract::State;
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use rust_embed::RustEmbed;

mod encoding;
mod preview;

use encoding::Encoding;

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

fn security_headers(h: &mut HeaderMap, shareable: bool) {
    let set = |h: &mut HeaderMap, k, v: &'static str| {
        h.insert(k, HeaderValue::from_static(v));
    };
    // Link-preview images and icons are fetched by other sites; everything
    // else stays same-origin.
    let corp = if shareable {
        "cross-origin"
    } else {
        "same-origin"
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
        HeaderValue::from_static(corp),
    );
    h.insert(
        "permissions-policy",
        HeaderValue::from_static(
            "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
        ),
    );
}

/// Validated `INSTAWRAPPED_PUBLIC_URL`, read once at startup.
#[derive(Clone, Default)]
struct Config {
    public_url: Option<String>,
}

async fn serve(
    State(cfg): State<Arc<Config>>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
) -> Response {
    let path = uri.path().trim_start_matches('/');
    let path = if path.is_empty() { "index.html" } else { path };
    let mut res = if method != Method::GET && method != Method::HEAD {
        let mut r = StatusCode::METHOD_NOT_ALLOWED.into_response();
        r.headers_mut()
            .insert(header::ALLOW, HeaderValue::from_static("GET, HEAD"));
        r
    } else if path == "healthz" {
        ([(header::CACHE_CONTROL, "no-store")], "ok").into_response()
    } else if path == "index.html" {
        index(&cfg, &headers)
    } else {
        file(path, &headers)
    };
    security_headers(res.headers_mut(), preview::is_shareable(path));
    res
}

/// index.html with absolute link-preview URLs filled in.
fn index(cfg: &Config, headers: &HeaderMap) -> Response {
    let Some(asset) = Assets::get("index.html") else {
        return (StatusCode::NOT_FOUND, "not found").into_response();
    };
    let origin = preview::origin(cfg.public_url.as_deref(), headers);
    let html = preview::render_index(&String::from_utf8_lossy(&asset.data), origin.as_deref());
    let mut res = Response::builder()
        .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-cache")
        .body(Body::from(html))
        .expect("static headers are valid");
    if cfg.public_url.is_none() {
        // The page depends on these headers when no public URL is configured.
        res.headers_mut().insert(
            header::VARY,
            HeaderValue::from_static("host, x-forwarded-proto"),
        );
    }
    res
}

/// A built file, as its precompressed `.br`/`.gz` copy when the client
/// accepts one. Release builds embed the files in the binary, so the body
/// borrows them directly instead of copying per request.
fn file(path: &str, headers: &HeaderMap) -> Response {
    // The compressed copies are only reachable through content negotiation.
    if path.ends_with(".br") || path.ends_with(".gz") {
        return (StatusCode::NOT_FOUND, "not found").into_response();
    }
    let Some(original) = Assets::get(path) else {
        return (StatusCode::NOT_FOUND, "not found").into_response();
    };
    let accept = headers
        .get(header::ACCEPT_ENCODING)
        .and_then(|v| v.to_str().ok());
    let has = |e: Encoding| Assets::get(&format!("{path}{}", e.suffix())).is_some();
    let enc = encoding::choose(accept, has(Encoding::Brotli), has(Encoding::Gzip));
    let asset = match enc {
        Encoding::Identity => original.clone(),
        e => Assets::get(&format!("{path}{}", e.suffix())).unwrap_or_else(|| original.clone()),
    };
    // The hash covers this representation's bytes, so each encoding gets its own tag.
    let etag = format!("\"{}\"", hex(&asset.metadata.sha256_hash()[..12]));
    // Vite puts content-hashed files under assets/; everything else may change.
    let cache = if path.starts_with("assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };
    let mut res = Response::builder()
        .header(header::CONTENT_TYPE, original.metadata.mimetype())
        .header(header::CACHE_CONTROL, cache)
        .header(header::ETAG, &etag)
        .header(header::VARY, "accept-encoding");
    if let Some(e) = enc.header() {
        res = res.header(header::CONTENT_ENCODING, e);
    }
    let not_modified = encoding::etag_matches(
        headers
            .get(header::IF_NONE_MATCH)
            .and_then(|v| v.to_str().ok()),
        &etag,
    );
    if not_modified {
        return res
            .status(StatusCode::NOT_MODIFIED)
            .body(Body::empty())
            .expect("static headers are valid");
    }
    let body = match asset.data {
        Cow::Borrowed(b) => Bytes::from_static(b),
        Cow::Owned(v) => Bytes::from(v),
    };
    res.body(Body::from(body))
        .expect("static headers are valid")
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn app(cfg: Config) -> Router {
    Router::new().fallback(serve).with_state(Arc::new(cfg))
}

/// Resolves on Ctrl+C or SIGTERM (what systemd sends on stop/restart).
async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let term = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut s) => {
                s.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };
    #[cfg(not(unix))]
    let term = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = term => {},
    }
}

// One thread: serving embedded files is cheap, and on a fraction of a CPU
// extra worker threads only cost memory and context switches.
#[tokio::main(flavor = "current_thread")]
async fn main() {
    match std::env::args().nth(1).as_deref() {
        Some("--version" | "-V") => {
            println!("instawrapped {}", env!("CARGO_PKG_VERSION"));
            return;
        }
        Some("--help" | "-h") => {
            println!(
                "instawrapped {}\n\nUsage: instawrapped [ADDR]\n\n\
                 ADDR defaults to $INSTAWRAPPED_ADDR, then 127.0.0.1:8080.\n\
                 Set INSTAWRAPPED_PUBLIC_URL (e.g. https://wrapped.example.com) for link previews.\n\
                 GET /healthz answers \"ok\" for health checks.",
                env!("CARGO_PKG_VERSION")
            );
            return;
        }
        _ => {}
    }
    let raw_addr = std::env::args()
        .nth(1)
        .or_else(|| std::env::var("INSTAWRAPPED_ADDR").ok())
        .unwrap_or_else(|| "127.0.0.1:8080".into());
    let Ok(addr) = raw_addr.parse::<SocketAddr>() else {
        eprintln!("error: {raw_addr:?} is not an address like 127.0.0.1:8080 (try --help)");
        std::process::exit(2);
    };
    if Assets::get("index.html").is_none() {
        eprintln!("warning: web/dist was empty at build time; run `make web` and rebuild");
    }
    let raw = std::env::var("INSTAWRAPPED_PUBLIC_URL").ok();
    let public_url = preview::configured(raw.as_deref());
    match (&raw, &public_url) {
        (Some(r), None) if !r.is_empty() => {
            eprintln!(
                "warning: ignoring INSTAWRAPPED_PUBLIC_URL={r:?}; expected http(s)://host[:port][/path]"
            )
        }
        (None, _) => eprintln!(
            "note: INSTAWRAPPED_PUBLIC_URL is not set; link previews will use the Host header"
        ),
        _ => {}
    }
    let listener = match tokio::net::TcpListener::bind(addr).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("error: cannot listen on {addr}: {e}");
            std::process::exit(1);
        }
    };
    println!("instawrapped on http://{addr}");
    axum::serve(listener, app(Config { public_url }))
        .with_graceful_shutdown(shutdown_signal())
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
        app(Config::default()).oneshot(req).await.unwrap()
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

    async fn get(path: &str, headers: &[(&str, &str)]) -> Response {
        let mut req = Request::builder().method("GET").uri(path);
        for (k, v) in headers {
            req = req.header(*k, *v);
        }
        app(Config::default())
            .oneshot(req.body(Body::empty()).unwrap())
            .await
            .unwrap()
    }

    async fn body_len(res: Response) -> usize {
        use http_body_util::BodyExt;
        res.into_body().collect().await.unwrap().to_bytes().len()
    }

    /// An embedded asset that has precompressed copies (needs a built web/dist).
    fn compressed_asset() -> Option<String> {
        Assets::iter()
            .find(|p| p.ends_with(".wasm") && Assets::get(&format!("{p}.br")).is_some())
            .map(|p| format!("/{p}"))
    }

    #[tokio::test]
    async fn precompressed_variants_are_served() {
        let Some(path) = compressed_asset() else {
            eprintln!("skipped: web/dist not built");
            return;
        };
        let plain = get(&path, &[]).await;
        assert_eq!(plain.headers().get(header::CONTENT_ENCODING), None);
        assert_eq!(plain.headers()[header::VARY], "accept-encoding");
        assert_eq!(plain.headers()[header::CONTENT_TYPE], "application/wasm");
        let plain_len = body_len(plain).await;

        let br = get(&path, &[("accept-encoding", "gzip, deflate, br")]).await;
        assert_eq!(br.headers()[header::CONTENT_ENCODING], "br");
        assert_eq!(
            br.headers()[header::CONTENT_TYPE],
            "application/wasm",
            "type of the original, not .br"
        );
        let br_len = body_len(br).await;
        assert!(br_len * 2 < plain_len, "br {br_len} vs {plain_len}");

        let gz = get(&path, &[("accept-encoding", "gzip")]).await;
        assert_eq!(gz.headers()[header::CONTENT_ENCODING], "gzip");
    }

    #[tokio::test]
    async fn etag_gives_304() {
        let Some(path) = compressed_asset() else {
            eprintln!("skipped: web/dist not built");
            return;
        };
        let first = get(&path, &[("accept-encoding", "br")]).await;
        let etag = first.headers()[header::ETAG].to_str().unwrap().to_string();
        let again = get(
            &path,
            &[("accept-encoding", "br"), ("if-none-match", &etag)],
        )
        .await;
        assert_eq!(again.status(), StatusCode::NOT_MODIFIED);
        assert_eq!(body_len(again).await, 0);
        // Each encoding is a different representation, so tags differ.
        let plain = get(&path, &[]).await;
        assert_ne!(plain.headers()[header::ETAG].to_str().unwrap(), etag);
    }

    #[tokio::test]
    async fn health_check() {
        let res = get("/healthz", &[]).await;
        assert_eq!(res.status(), StatusCode::OK);
        assert_eq!(res.headers()[header::CACHE_CONTROL], "no-store");
    }

    #[tokio::test]
    async fn missing_files_are_404() {
        assert_eq!(
            send("GET", "/../Cargo.toml").await.status(),
            StatusCode::NOT_FOUND
        );
    }
}
