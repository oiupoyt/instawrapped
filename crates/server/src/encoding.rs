//! Picking a precompressed variant and answering conditional requests.
//! The build writes `.br` and `.gz` next to each compressible file, so the
//! server never compresses at request time (it runs on a fraction of a CPU).

/// A content encoding the server can send.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Encoding {
    Brotli,
    Gzip,
    Identity,
}

impl Encoding {
    pub fn suffix(self) -> &'static str {
        match self {
            Encoding::Brotli => ".br",
            Encoding::Gzip => ".gz",
            Encoding::Identity => "",
        }
    }

    pub fn header(self) -> Option<&'static str> {
        match self {
            Encoding::Brotli => Some("br"),
            Encoding::Gzip => Some("gzip"),
            Encoding::Identity => None,
        }
    }
}

/// The best encoding the client accepts among those available (`br` before
/// `gzip`), honouring `q=0` refusals and the `*` wildcard.
pub fn choose(accept: Option<&str>, has_br: bool, has_gz: bool) -> Encoding {
    let Some(accept) = accept else {
        return Encoding::Identity;
    };
    // q-value per coding; a missing q means 1, an unparsable one means 0.
    let q = |name: &str| -> Option<f32> {
        accept.split(',').find_map(|part| {
            let mut it = part.split(';');
            let coding = it.next()?.trim();
            if !coding.eq_ignore_ascii_case(name) {
                return None;
            }
            let q = it
                .find_map(|p| {
                    let (k, v) = p.split_once('=')?;
                    k.trim()
                        .eq_ignore_ascii_case("q")
                        .then(|| v.trim().parse().unwrap_or(0.0))
                })
                .unwrap_or(1.0);
            Some(q)
        })
    };
    let wildcard = q("*");
    let accepts = |name: &str| q(name).or(wildcard).is_some_and(|v| v > 0.0);
    if has_br && accepts("br") {
        Encoding::Brotli
    } else if has_gz && accepts("gzip") {
        Encoding::Gzip
    } else {
        Encoding::Identity
    }
}

/// Whether an `If-None-Match` header matches the entity tag (weak or strong).
pub fn etag_matches(if_none_match: Option<&str>, etag: &str) -> bool {
    let Some(header) = if_none_match else {
        return false;
    };
    header
        .split(',')
        .map(str::trim)
        .any(|t| t == "*" || t.trim_start_matches("W/") == etag)
}

#[cfg(test)]
mod tests {
    use super::*;
    use Encoding::*;

    #[test]
    fn prefers_brotli_then_gzip() {
        assert_eq!(choose(Some("gzip, deflate, br, zstd"), true, true), Brotli);
        assert_eq!(choose(Some("gzip, deflate"), true, true), Gzip);
        assert_eq!(
            choose(Some("br"), false, true),
            Identity,
            "br unavailable, gzip not accepted"
        );
        assert_eq!(choose(Some("gzip, br"), false, true), Gzip);
        assert_eq!(choose(None, true, true), Identity);
        assert_eq!(choose(Some(""), true, true), Identity);
    }

    #[test]
    fn honours_q_values_and_wildcard() {
        assert_eq!(choose(Some("br;q=0, gzip"), true, true), Gzip);
        assert_eq!(choose(Some("br;q=0.0, gzip;q=0"), true, true), Identity);
        assert_eq!(choose(Some("*"), true, true), Brotli);
        assert_eq!(choose(Some("*;q=0"), true, true), Identity);
        assert_eq!(
            choose(Some("BR ; Q=1"), true, false),
            Brotli,
            "case-insensitive"
        );
        assert_eq!(choose(Some("identity"), true, true), Identity);
    }

    #[test]
    fn etags() {
        let tag = "\"abc\"";
        assert!(etag_matches(Some("\"abc\""), tag));
        assert!(etag_matches(Some("W/\"abc\""), tag));
        assert!(etag_matches(Some("\"x\", \"abc\""), tag));
        assert!(etag_matches(Some("*"), tag));
        assert!(!etag_matches(Some("\"abd\""), tag));
        assert!(!etag_matches(None, tag));
    }
}
