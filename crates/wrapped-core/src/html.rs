//! Parsing for Instagram's HTML export format.
//!
//! The HTML export differs from JSON in ways that matter:
//! - Timestamps are text like `Dec 04, 2026 9:41 pm`: minute precision and no
//!   time zone. They are returned here as naive wall-clock milliseconds; the
//!   builder converts them to UTC once it knows the zone (see `calibration`).
//! - Text is real UTF-8 with HTML entities, so no mojibake repair applies.
//! - Class names are generated (`_a6-g`, `_a6-p`) and change between versions.
//!   Only `uiBoxWhite`, the long-lived "record box" class, is relied on, and
//!   there is a structural fallback when it is missing.

use chrono::{DateTime, NaiveDate};
use unicode_segmentation::UnicodeSegmentation;

use crate::model::{Message, MessageKind, Ms, Reaction, ShareKind};
use crate::parse::{is_system_line, share_kind};
use crate::text;

/// A minimal element tree, enough for the queries below.
#[derive(Debug, Default)]
pub(crate) struct El {
    name: String,
    class: String,
    href: Option<String>,
    src: Option<String>,
    children: Vec<Node>,
}

#[derive(Debug)]
enum Node {
    El(El),
    Text(String),
}

fn decode(raw: &str) -> String {
    html_escape::decode_html_entities(raw).into_owned()
}

/// Parses a document into an `El` rooted at a synthetic `#root`.
pub(crate) fn parse(src: &str) -> El {
    let mut root = El {
        name: "#root".into(),
        ..El::default()
    };
    let Ok(dom) = tl::parse(src, tl::ParserOptions::default()) else {
        return root;
    };
    let parser = dom.parser();
    root.children = dom
        .children()
        .iter()
        .filter_map(|h| convert(*h, parser, 0))
        .collect();
    root
}

fn convert(handle: tl::NodeHandle, parser: &tl::Parser, depth: usize) -> Option<Node> {
    // Generated pages nest ~25 deep; the cap only guards against hostile input.
    if depth > 200 {
        return None;
    }
    match handle.get(parser)? {
        tl::Node::Tag(tag) => {
            let name = tag.name().as_utf8_str().to_ascii_lowercase();
            if name == "script" || name == "style" || name == "head" {
                return None;
            }
            let attr = |k: &str| {
                tag.attributes()
                    .get(k)
                    .flatten()
                    .map(|v| decode(&v.as_utf8_str()))
            };
            let children = tag
                .children()
                .top()
                .iter()
                .filter_map(|c| convert(*c, parser, depth + 1))
                .collect();
            Some(Node::El(El {
                class: attr("class").unwrap_or_default(),
                href: attr("href"),
                src: attr("src"),
                name,
                children,
            }))
        }
        tl::Node::Raw(raw) => {
            let t = decode(&raw.as_utf8_str());
            (!t.trim().is_empty()).then_some(Node::Text(t))
        }
        tl::Node::Comment(_) => None,
    }
}

impl El {
    fn elements(&self) -> impl Iterator<Item = &El> {
        self.children.iter().filter_map(|n| match n {
            Node::El(e) => Some(e),
            Node::Text(_) => None,
        })
    }

    fn find(&self, name: &str) -> Option<&El> {
        if self.name == name {
            return Some(self);
        }
        self.elements().find_map(|e| e.find(name))
    }

    fn walk<'a>(&'a self, out: &mut Vec<&'a El>) {
        out.push(self);
        for e in self.elements() {
            e.walk(out);
        }
    }

    /// Trimmed text nodes in document order, optionally skipping subtrees.
    fn texts_where<'a>(&'a self, skip: &dyn Fn(&El) -> bool, out: &mut Vec<&'a str>) {
        for n in &self.children {
            match n {
                Node::Text(t) if !t.trim().is_empty() => out.push(t.trim()),
                Node::El(e) if !skip(e) => e.texts_where(skip, out),
                _ => {}
            }
        }
    }

    fn texts(&self) -> Vec<&str> {
        let mut out = Vec::new();
        self.texts_where(&|_| false, &mut out);
        out
    }

    fn is_block(&self) -> bool {
        self.class.split_whitespace().any(|c| c == "uiBoxWhite")
    }
}

const MONTHS: [&str; 12] = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
];

/// `Dec`, `Dec.`, `December` (and `Sept`), case-insensitive.
fn month(word: &str) -> Option<u32> {
    let w = word.trim_end_matches('.').to_ascii_lowercase();
    MONTHS
        .iter()
        .position(|m| w == *m || w == m[..3] || (*m == "september" && w == "sept"))
        .map(|i| i as u32 + 1)
}

/// `Dec 04, 2026 9:41 pm`, `December 4, 2026 at 9:41 PM`, `Dec 4, 2026 21:41`,
/// optionally led by a weekday, as naive milliseconds. The whole string must
/// be a date, so a caption that merely contains one is not mistaken for it.
pub(crate) fn parse_date(s: &str) -> Option<Ms> {
    let s = s.replace(['\u{202f}', '\u{a0}'], " ");
    let mut t: Vec<&str> = s.split_whitespace().collect();
    if t.first().is_some_and(|w| {
        w.ends_with(',') && w.len() > 4 && w[..w.len() - 1].chars().all(char::is_alphabetic)
    }) {
        t.remove(0);
    }
    let month = month(t.first()?)?;
    let day: u32 = t.get(1)?.strip_suffix(',')?.parse().ok()?;
    let year: i32 = t.get(2)?.parse().ok()?;
    let mut i = 3;
    if t.get(i).is_some_and(|w| w.eq_ignore_ascii_case("at")) {
        i += 1;
    }
    let mut clock = (*t.get(i)?).to_ascii_lowercase();
    i += 1;
    let mut meridiem = None;
    for suffix in ["am", "pm"] {
        if let Some(c) = clock.strip_suffix(suffix) {
            meridiem = Some(suffix);
            clock = c.to_string();
        }
    }
    if meridiem.is_none()
        && let Some(w) = t.get(i).map(|w| w.to_ascii_lowercase().replace('.', ""))
        && (w == "am" || w == "pm")
    {
        meridiem = Some(if w == "am" { "am" } else { "pm" });
        i += 1;
    }
    // A trailing zone label (`UTC`, `PST`) is allowed and ignored here.
    if t.len() > i + 1
        || t.get(i)
            .is_some_and(|w| !w.chars().all(|c| c.is_ascii_uppercase()))
    {
        return None;
    }
    let mut parts = clock.split(':');
    let mut hour: u32 = parts.next()?.parse().ok()?;
    let minute: u32 = parts.next()?.parse().ok()?;
    let second: u32 = parts.next().map_or(Some(0), |x| x.parse().ok())?;
    match meridiem {
        Some(_) if !(1..=12).contains(&hour) => return None,
        Some("am") if hour == 12 => hour = 0,
        Some("pm") if hour != 12 => hour += 12,
        _ => {}
    }
    let dt = NaiveDate::from_ymd_opt(year, month, day)?.and_hms_opt(hour, minute, second)?;
    Some(dt.and_utc().timestamp_millis())
}

/// The chat title from the page header.
fn title(root: &El) -> Option<String> {
    root.find("h1")
        .map(|h| clean_name(&h.texts().join(" ")))
        .filter(|t| !t.is_empty())
}

/// Removes invisible direction and joiner marks that Meta wraps around some
/// names (`\u{200e}name\u{200e}`), so the title and sender of one person match.
pub(crate) fn clean_name(s: &str) -> String {
    s.chars()
        .filter(|c| {
            !matches!(c, '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{feff}')
        })
        .collect::<String>()
        .trim()
        .to_string()
}

/// Messages from one `message_N.html`, oldest first, timestamps naive.
pub(crate) fn messages(root: &El) -> (Option<String>, Vec<Message>) {
    let Some(main) = root.find("main") else {
        return (title(root), Vec::new());
    };
    // A message is an element whose direct children are: an h2 (sender), a
    // content div, and a last div whose whole text is a date. Pagination and
    // other furniture have no h2 and are skipped.
    let mut out: Vec<Message> = main
        .elements()
        .filter_map(|block| {
            let kids: Vec<&El> = block.elements().collect();
            let sender = clean_name(&kids.first().filter(|e| e.name == "h2")?.texts().join(" "));
            let ts = kids.last().and_then(|e| parse_date(&e.texts().join(" ")))?;
            let content = (kids.len() >= 3).then(|| kids[1]);
            Some(message(sender, ts, content))
        })
        .collect();
    // Files list newest first; reversing keeps same-minute messages in order
    // through the later stable sort.
    out.reverse();
    (title(root), out)
}

fn message(sender: String, ts: Ms, content: Option<&El>) -> Message {
    let mut all = Vec::new();
    if let Some(c) = content {
        c.walk(&mut all);
    }
    let reactions = all
        .iter()
        .filter(|e| e.name == "li")
        .filter_map(|li| reaction(&li.texts().join(" ")))
        .collect();

    // The message's own text is the first element holding text, in reading
    // order, before any share preview, caption or reaction list. Its text
    // nodes are the lines of a multi-line message (split by <br>).
    let first_text = content.and_then(first_text_block);
    let system = first_text.as_deref().is_some_and(is_system_line);
    let has = |tag: &str| all.iter().any(|e| e.name == tag);
    // A link to an Instagram reel, post or story is a share; any other link
    // after an "X sent an attachment." line is a shared web link.
    let share = all.iter().find_map(|e| {
        let href = e.href.as_deref()?;
        let k = share_kind(href);
        (href.contains("instagram.com/") && k != ShareKind::Link).then_some(k)
    });
    let kind = if let Some(k) = share {
        MessageKind::Share(k)
    } else if system
        && all
            .iter()
            .any(|e| e.href.as_deref().is_some_and(|h| h.starts_with("http")))
    {
        MessageKind::Share(ShareKind::Link)
    } else if has("video") {
        MessageKind::Video
    } else if has("audio") {
        MessageKind::Audio
    } else if has("img") {
        MessageKind::Photo
    } else if first_text.is_some() && !system {
        MessageKind::Text
    } else {
        MessageKind::System
    };
    // Same rule as JSON: system lines are not the user's words.
    let text = first_text.filter(|_| !system);
    Message {
        ts,
        sender,
        text,
        kind,
        reactions,
    }
}

fn first_text_block(el: &El) -> Option<String> {
    if el.name == "ul" || el.name == "a" {
        return None;
    }
    let lines: Vec<&str> = el
        .children
        .iter()
        .filter_map(|n| match n {
            Node::Text(t) => Some(t.trim()).filter(|t| !t.is_empty()),
            Node::El(_) => None,
        })
        .collect();
    if !lines.is_empty() {
        return Some(lines.join("\n"));
    }
    el.elements().find_map(first_text_block)
}

/// `❤️Some Name` -> emoji `❤`, actor `Some Name`. The export writes the emoji
/// and the reactor's display name with nothing in between.
fn reaction(s: &str) -> Option<Reaction> {
    let mut emoji = None;
    let mut end = 0;
    for (i, g) in s.grapheme_indices(true) {
        let Some(e) = text::emojis(g).next() else {
            break;
        };
        emoji.get_or_insert(e);
        end = i + g.len();
    }
    let actor = s[end..].trim();
    if actor.is_empty() {
        return None;
    }
    Some(Reaction {
        emoji: emoji?,
        actor: actor.to_string(),
    })
}

/// One event per record box that holds a date, as `(naive ms, target)`.
/// The innermost dated box wins, so a list wrapper is not counted as a record.
pub(crate) fn records(root: &El) -> Vec<(Ms, Option<String>)> {
    let Some(main) = root.find("main") else {
        return Vec::new();
    };
    let mut boxes = Vec::new();
    main.walk(&mut boxes);
    boxes.retain(|e| e.is_block());
    if boxes.is_empty() {
        // Structural fallback: each top-level child of <main> is a record.
        boxes = main.elements().collect();
    }
    boxes
        .into_iter()
        .filter_map(|b| {
            let mut own = Vec::new();
            b.texts_where(&|e| e.is_block(), &mut own);
            let ts = own.iter().find_map(|t| parse_date(t))?;
            Some((ts, target(b)))
        })
        .collect()
}

/// The account a record is about. Likes and saves hold it in an "Owner"
/// section as the value after a `Username` label (the section's heading is
/// the word "Owner"), so a labelled value wins; then the first heading (the
/// account on follow lists); then the first link whose text is not a URL.
fn target(b: &El) -> Option<String> {
    let texts = b.texts();
    if let Some(v) = texts
        .windows(2)
        .find(|w| w[0] == "Username")
        .map(|w| w[1].to_string())
    {
        return Some(v);
    }
    let mut all = Vec::new();
    b.walk(&mut all);
    let pick = |e: &&El| {
        let t = e.texts().join(" ");
        (!t.is_empty() && !t.starts_with("http")).then_some(t)
    };
    all.iter()
        .filter(|e| e.name == "h2")
        .find_map(pick)
        .or_else(|| all.iter().filter(|e| e.name == "a").find_map(pick))
}

/// `(naive ms, image path)` for each record in profile_photos.html. Paths are
/// relative to the export root, as the export writes them; web links are skipped.
pub(crate) fn profile_photos(root: &El) -> Vec<(Ms, String)> {
    let Some(main) = root.find("main") else {
        return Vec::new();
    };
    let mut boxes = Vec::new();
    main.walk(&mut boxes);
    boxes
        .into_iter()
        .filter(|b| b.is_block())
        .filter_map(|b| {
            let ts = b.texts().iter().find_map(|t| parse_date(t))?;
            let mut all = Vec::new();
            b.walk(&mut all);
            let src = all
                .iter()
                .filter(|e| e.name == "img")
                .find_map(|e| e.src.clone().filter(|s| !s.contains("://")))?;
            Some((ts, src))
        })
        .collect()
}

/// `Name` and `Username` from personal_information.html: table rows whose
/// first text is the label and next text the value.
pub(crate) fn owner_names(root: &El) -> Vec<String> {
    let mut all = Vec::new();
    root.walk(&mut all);
    let mut out = Vec::new();
    for label in ["Name", "Username"] {
        if let Some(v) = all.iter().filter(|e| e.name == "td").find_map(|td| {
            let t = td.texts();
            (t.first() == Some(&label))
                .then(|| t.get(1).map(|v| v.to_string()))
                .flatten()
        }) {
            out.push(v);
        }
    }
    out
}

/// `naive - utc` offsets, in ms, from records that carry both an RFC 3339
/// timestamp and the formatted date (login and logout activity do). This is
/// how the export's display zone is measured instead of guessed.
pub(crate) fn calibration(root: &El) -> Vec<Ms> {
    let mut boxes = Vec::new();
    root.walk(&mut boxes);
    boxes
        .into_iter()
        .filter(|e| e.is_block())
        .filter_map(|b| {
            let t = b.texts();
            let utc = t
                .iter()
                .find_map(|x| DateTime::parse_from_rfc3339(x).ok())?;
            let naive = t.iter().find_map(|x| parse_date(x))?;
            Some(naive - utc.timestamp_millis())
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ms(y: i32, mo: u32, d: u32, h: u32, mi: u32) -> Ms {
        NaiveDate::from_ymd_opt(y, mo, d)
            .unwrap()
            .and_hms_opt(h, mi, 0)
            .unwrap()
            .and_utc()
            .timestamp_millis()
    }

    #[test]
    fn dates_in_every_seen_shape() {
        assert_eq!(
            parse_date("Dec 04, 2026 9:41 pm"),
            Some(ms(2026, 12, 4, 21, 41))
        );
        assert_eq!(
            parse_date("Dec 4, 2026 12:05 am"),
            Some(ms(2026, 12, 4, 0, 5))
        );
        assert_eq!(
            parse_date("Dec 4, 2026 12:05 pm"),
            Some(ms(2026, 12, 4, 12, 5))
        );
        assert_eq!(
            parse_date("Thursday, December 4, 2026 at 9:41\u{202f}pm UTC"),
            Some(ms(2026, 12, 4, 21, 41))
        );
        assert_eq!(
            parse_date("Dec 4, 2026 21:41"),
            Some(ms(2026, 12, 4, 21, 41))
        );
        assert_eq!(
            parse_date("Sep 30, 2026 7:02 AM"),
            Some(ms(2026, 9, 30, 7, 2))
        );
    }

    #[test]
    fn non_dates_are_rejected() {
        for s in [
            "Dec 4, 2026 9:41 pm was fun",
            "see you Dec 4, 2026",
            "Decide 4, 2026 9:41 pm",
            "Dec 32, 2026 9:41 pm",
            "Dec 4, 2026 13:41 pm",
            "",
        ] {
            assert_eq!(parse_date(s), None, "{s:?}");
        }
    }

    #[test]
    fn reactions_split_emoji_from_name() {
        assert_eq!(
            reaction("❤️Kat R"),
            Some(Reaction {
                emoji: "❤".into(),
                actor: "Kat R".into()
            })
        );
        assert_eq!(reaction("😂nikhil 1").unwrap().actor, "nikhil 1");
        assert_eq!(reaction("👍🏽sam").unwrap().emoji, "👍🏽");
        assert_eq!(reaction("no emoji"), None);
    }
}
