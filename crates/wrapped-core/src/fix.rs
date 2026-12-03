//! Repair for the Instagram export's text encoding.
//!
//! Meta writes UTF-8 text by escaping every byte as its own code point
//! (`"\u00f0\u009f\u0098\u0082"` instead of `"😂"`). A string that only
//! holds code points <= U+00FF and whose bytes form valid UTF-8 is re-decoded;
//! anything else is left alone, so already-correct text survives.

use serde_json::Value;

/// Returns the repaired string, or `None` when `s` needs no repair.
pub fn fix_mojibake(s: &str) -> Option<String> {
    if s.is_ascii() || s.chars().any(|c| u32::from(c) > 0xFF) {
        return None;
    }
    let bytes: Vec<u8> = s.chars().map(|c| u32::from(c) as u8).collect();
    String::from_utf8(bytes).ok()
}

/// Repairs every string value (and object key) in place.
pub fn fix_value(value: &mut Value) {
    match value {
        Value::String(s) => {
            if let Some(fixed) = fix_mojibake(s) {
                *s = fixed;
            }
        }
        Value::Array(items) => items.iter_mut().for_each(fix_value),
        Value::Object(map) => {
            let needs_key_fix = map.keys().any(|k| fix_mojibake(k).is_some());
            if needs_key_fix {
                let old = std::mem::take(map);
                for (k, v) in old {
                    map.insert(fix_mojibake(&k).unwrap_or(k), v);
                }
            }
            map.values_mut().for_each(fix_value);
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repairs_emoji_and_accents() {
        assert_eq!(
            fix_mojibake("\u{f0}\u{9f}\u{98}\u{82}").as_deref(),
            Some("😂")
        );
        assert_eq!(fix_mojibake("caf\u{c3}\u{a9}").as_deref(), Some("café"));
        assert_eq!(
            fix_mojibake("\u{e0}\u{a4}\u{a8}\u{e0}\u{a4}\u{ae}").as_deref(),
            Some("नम")
        );
    }

    #[test]
    fn leaves_correct_text_alone() {
        assert_eq!(fix_mojibake("plain ascii"), None);
        assert_eq!(fix_mojibake("already 😂"), None);
        // Real latin-1 "é" is not valid UTF-8 on its own.
        assert_eq!(fix_mojibake("caf\u{e9}"), None);
    }

    #[test]
    fn fixes_nested_values() {
        let mut v = serde_json::json!({"a": ["\u{c3}\u{a9}", 1], "b": {"c": "ok"}});
        fix_value(&mut v);
        assert_eq!(v, serde_json::json!({"a": ["é", 1], "b": {"c": "ok"}}));
    }
}
