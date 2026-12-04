//! Link-preview support. Chat apps and social sites only show an image when
//! `og:image` is an absolute URL, so index.html carries an `__ORIGIN__`
//! token that is filled in per request.

use axum::http::HeaderMap;

/// Files that other sites' link previews and the OS share sheet load
/// directly; they get a cross-origin resource policy so those clients can.
const SHAREABLE: &[&str] = &[
    "og.png",
    "icon.svg",
    "favicon-32.png",
    "apple-touch-icon.png",
    "icon-192.png",
    "icon-512.png",
];

pub fn is_shareable(path: &str) -> bool {
    SHAREABLE.contains(&path)
}

/// Host names and ports only: letters, digits, dots, hyphens, one `:port`.
/// Anything else (quotes, spaces, `/`, `@`) could break out of the HTML
/// attribute the origin is written into, so it is rejected, not escaped.
fn valid_host(host: &str) -> bool {
    let (name, port) = match host.rsplit_once(':') {
        Some((n, p)) => (n, Some(p)),
        None => (host, None),
    };
    !name.is_empty()
        && name.len() <= 253
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
        && port
            .is_none_or(|p| !p.is_empty() && p.len() <= 5 && p.bytes().all(|b| b.is_ascii_digit()))
}

/// `INSTAWRAPPED_PUBLIC_URL`, if it is a plain http(s) URL. Trailing `/` removed.
pub fn configured(value: Option<&str>) -> Option<String> {
    let v = value?.trim().trim_end_matches('/');
    let rest = v
        .strip_prefix("https://")
        .or_else(|| v.strip_prefix("http://"))?;
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    let path_ok = path
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b"-._~/".contains(&b));
    (valid_host(host) && path_ok).then(|| v.to_string())
}

/// The origin to write into the page: the configured URL, else one built
/// from `Host` (and `X-Forwarded-Proto` behind a TLS proxy), else `None`.
pub fn origin(configured: Option<&str>, headers: &HeaderMap) -> Option<String> {
    if let Some(c) = configured {
        return Some(c.to_string());
    }
    let host = headers.get("host")?.to_str().ok()?;
    if !valid_host(host) {
        return None;
    }
    let https = headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|p| p.eq_ignore_ascii_case("https"));
    Some(format!("{}://{host}", if https { "https" } else { "http" }))
}

/// index.html with every `__ORIGIN__` replaced. `None` leaves URLs
/// root-relative, which browsers still resolve.
pub fn render_index(html: &str, origin: Option<&str>) -> String {
    html.replace("__ORIGIN__", origin.unwrap_or(""))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    fn headers(pairs: &[(&'static str, &'static str)]) -> HeaderMap {
        let mut h = HeaderMap::new();
        for (k, v) in pairs {
            h.insert(*k, HeaderValue::from_static(v));
        }
        h
    }

    #[test]
    fn configured_url_must_be_plain_http() {
        assert_eq!(
            configured(Some("https://wrapped.example.com/")).as_deref(),
            Some("https://wrapped.example.com")
        );
        assert_eq!(
            configured(Some("http://192.168.1.5:8080")).as_deref(),
            Some("http://192.168.1.5:8080")
        );
        assert_eq!(
            configured(Some("https://example.com/insta")).as_deref(),
            Some("https://example.com/insta")
        );
        assert_eq!(configured(Some("javascript:alert(1)")), None);
        assert_eq!(configured(Some("https://x.com/\"><script>")), None);
        assert_eq!(configured(Some("")), None);
        assert_eq!(configured(None), None);
    }

    #[test]
    fn configured_origin_wins_over_host() {
        let h = headers(&[("host", "attacker.example")]);
        assert_eq!(
            origin(Some("https://wrapped.example.com"), &h).as_deref(),
            Some("https://wrapped.example.com")
        );
    }

    #[test]
    fn origin_from_host_and_proxy_scheme() {
        assert_eq!(
            origin(None, &headers(&[("host", "127.0.0.1:8080")])).as_deref(),
            Some("http://127.0.0.1:8080")
        );
        let proxied = headers(&[
            ("host", "wrapped.example.com"),
            ("x-forwarded-proto", "https"),
        ]);
        assert_eq!(
            origin(None, &proxied).as_deref(),
            Some("https://wrapped.example.com")
        );
    }

    #[test]
    fn hostile_host_headers_are_ignored() {
        for bad in [
            "evil.com\"><script>alert(1)</script>",
            "a b",
            "x.com/path",
            "user@x.com",
            "",
        ] {
            let mut h = HeaderMap::new();
            if let Ok(v) = HeaderValue::from_str(bad) {
                h.insert("host", v);
            }
            assert_eq!(origin(None, &h), None, "{bad:?}");
        }
    }

    #[test]
    fn index_gets_absolute_or_relative_urls() {
        let html = r#"<meta content="__ORIGIN__/og.png"><meta content="__ORIGIN__/">"#;
        assert_eq!(
            render_index(html, Some("https://w.example")),
            r#"<meta content="https://w.example/og.png"><meta content="https://w.example/">"#
        );
        assert_eq!(
            render_index(html, None),
            r#"<meta content="/og.png"><meta content="/">"#
        );
    }

    #[test]
    fn shareable_files_only() {
        assert!(is_shareable("og.png"));
        assert!(!is_shareable("index.html"));
        assert!(!is_shareable("assets/worker.js"));
    }
}
