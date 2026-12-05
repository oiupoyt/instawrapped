//! Tolerant parsing of export files into [`Export`].
//!
//! Meta renames keys and moves folders between export versions, so files are
//! recognised by file name rather than full path, JSON is walked as an untyped
//! [`Value`], and every field is optional. A file that cannot be read becomes a
//! warning; it never aborts the whole export.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use serde_json::Value;

use crate::fix::fix_value;
use crate::html;
use crate::model::{
    Event, EventKind, Export, Format, Message, MessageKind, Ms, Reaction, ShareKind, Thread,
};

/// Folders that hold DM threads, each thread in its own sub-folder.
const THREAD_FOLDERS: &[&str] = &[
    "inbox",
    "message_requests",
    "archived_threads",
    "filtered_threads",
];

/// Plausible timestamp window (2010-01-01 .. 2040-01-01), in ms.
const MIN_TS: Ms = 1_262_304_000_000;
const MAX_TS: Ms = 2_208_988_800_000;

#[derive(Debug, Clone, PartialEq, Eq)]
enum FileKind {
    Messages {
        thread_key: String,
    },
    PersonalInfo,
    Events(EventKind),
    /// Records with both an exact UTC time and the formatted one (HTML only).
    Calibration,
    /// The owner's profile photo history.
    ProfilePhotos,
}

/// Meta's HTML exports in the one real export checked used a fixed UTC-8.
/// Used only when no login records are available to measure the offset.
const DEFAULT_HTML_OFFSET_MS: Ms = -8 * 3_600_000;

fn normalize_path(path: &str) -> String {
    path.replace('\\', "/").trim_start_matches("./").to_string()
}

/// Strips the extension and a trailing `_<digits>`: `posts_1.json` -> `posts`.
fn base_stem(file_name: &str) -> Option<&str> {
    let stem = file_name
        .strip_suffix(".json")
        .or_else(|| file_name.strip_suffix(".html"))?;
    match stem.rsplit_once('_') {
        Some((head, tail)) if !tail.is_empty() && tail.bytes().all(|b| b.is_ascii_digit()) => {
            Some(head)
        }
        _ => Some(stem),
    }
}

fn classify(path: &str) -> Option<FileKind> {
    let segments: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    let (file_name, dirs) = segments.split_last()?;
    let stem = base_stem(file_name)?;
    // Insights pages reuse names like stories/reels but describe reach, not
    // things you posted.
    if dirs.contains(&"past_instagram_insights") {
        return None;
    }
    if stem == "logout_activity" {
        return Some(FileKind::Calibration);
    }

    if stem == "message" {
        let n = dirs.len();
        if n >= 2 && THREAD_FOLDERS.contains(&dirs[n - 2]) {
            return Some(FileKind::Messages {
                thread_key: format!("{}/{}", dirs[n - 2], dirs[n - 1]),
            });
        }
        return None;
    }
    let in_dir = |name: &str| dirs.contains(&name);
    let kind = match stem {
        "personal_information" => return Some(FileKind::PersonalInfo),
        "profile_photos" => return Some(FileKind::ProfilePhotos),
        "liked_posts" => EventKind::Like,
        "liked_comments" => EventKind::CommentLike,
        "post_comments" | "reels_comments" => EventKind::Comment,
        "comments" if in_dir("comments") => EventKind::Comment,
        "saved_posts" => EventKind::Save,
        "stories" if !in_dir("story_interactions") => EventKind::StoryPost,
        "posts" if !in_dir("saved") => EventKind::Post,
        "reels" if in_dir("media") || in_dir("content") => EventKind::ReelPost,
        "following" => EventKind::Follow,
        "followers" => EventKind::FollowedBy,
        "story_likes"
        | "emoji_sliders"
        | "polls"
        | "questions"
        | "quizzes"
        | "countdowns"
        | "story_reaction_sticker_reactions" => EventKind::StoryInteraction,
        "recent_searches"
        | "account_searches"
        | "word_or_phrase_searches"
        | "profile_searches"
        | "keyword_searches"
        | "tags_searches" => EventKind::Search,
        "login_activity" => EventKind::Login,
        _ => return None,
    };
    Some(FileKind::Events(kind))
}

/// Whether a path is worth reading. Lets archive readers skip media entries.
pub fn wants(path: &str) -> bool {
    let p = normalize_path(path);
    (p.ends_with(".json") || p.ends_with(".html")) && classify(&p).is_some()
}

/// HTML data is kept apart, with naive wall-clock times, until `finish`
/// knows the zone to convert from (and whether JSON makes it redundant).
#[derive(Default)]
struct HtmlParts {
    seen: bool,
    threads: HashMap<String, (Option<String>, Vec<Message>)>,
    events: Vec<Event>,
    sources: BTreeSet<EventKind>,
    offsets: Vec<Ms>,
    profile_photos: Vec<(Ms, String)>,
}

#[derive(Default)]
pub struct ExportBuilder {
    threads: HashMap<String, Thread>,
    events: Vec<Event>,
    sources: BTreeSet<EventKind>,
    owner_hints: Vec<String>,
    seen: HashSet<String>,
    warnings: Vec<String>,
    json_seen: bool,
    html: HtmlParts,
    profile_photos: Vec<(Ms, String)>,
}

impl ExportBuilder {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn warn(&mut self, message: String) {
        self.warnings.push(message);
    }

    /// Feeds one file. Unknown or malformed files are skipped with a warning.
    pub fn add_file(&mut self, path: &str, bytes: &[u8]) {
        let path = normalize_path(path);
        let Some(kind) = classify(&path) else { return };
        if !self.seen.insert(path.clone()) {
            return;
        }
        if path.ends_with(".html") {
            return self.add_html(&path, kind, bytes);
        }
        self.json_seen = true;
        let mut value: Value = match serde_json::from_slice(bytes) {
            Ok(v) => v,
            Err(e) => {
                self.warnings.push(format!("{path}: not valid JSON ({e})"));
                return;
            }
        };
        fix_value(&mut value);
        match kind {
            FileKind::Messages { thread_key } => self.add_thread(thread_key, &value),
            FileKind::PersonalInfo => self.owner_hints.extend(owner_names(&value)),
            FileKind::Events(kind) => {
                self.sources.insert(kind);
                self.events.extend(records(&value).filter_map(|item| {
                    Some(Event {
                        ts: find_ts(item)?,
                        kind,
                        target: find_target(item),
                    })
                }));
            }
            FileKind::Calibration => {}
            FileKind::ProfilePhotos => {
                self.profile_photos
                    .extend(records(&value).filter_map(|item| {
                        let uri = str_at(item, "uri").filter(|u| !u.contains("://"))?;
                        Some((find_ts(item)?, uri.to_string()))
                    }));
            }
        }
    }

    fn add_html(&mut self, path: &str, kind: FileKind, bytes: &[u8]) {
        let Ok(src) = std::str::from_utf8(bytes) else {
            self.warnings.push(format!("{path}: not valid UTF-8"));
            return;
        };
        let root = html::parse(src);
        let h = &mut self.html;
        h.seen = true;
        match kind {
            FileKind::Messages { thread_key } => {
                let (title, messages) = html::messages(&root);
                let entry = h.threads.entry(thread_key).or_default();
                if entry.0.is_none() {
                    entry.0 = title;
                }
                entry.1.extend(messages);
            }
            FileKind::PersonalInfo => self.owner_hints.extend(html::owner_names(&root)),
            FileKind::Calibration => h.offsets.extend(html::calibration(&root)),
            FileKind::ProfilePhotos => h.profile_photos.extend(html::profile_photos(&root)),
            FileKind::Events(kind) => {
                if kind == EventKind::Login {
                    h.offsets.extend(html::calibration(&root));
                }
                h.sources.insert(kind);
                h.events
                    .extend(html::records(&root).into_iter().map(|(ts, target)| Event {
                        ts,
                        kind,
                        target,
                    }));
            }
        }
    }

    /// Moves HTML data into the main collections, converting naive times to
    /// UTC with the offset measured from login records (or the default).
    fn merge_html(&mut self, notes: &mut Vec<String>) {
        let h = std::mem::take(&mut self.html);
        let (offset, measured) = html_offset(&h.offsets);
        let zone = utc_label(offset);
        notes.push(if measured {
            format!(
                "Instagram wrote the times in this export to the minute, in {zone}. They were \
                 converted to your time zone using your login records, which also carry exact times."
            )
        } else {
            format!(
                "Instagram wrote the times in this export to the minute, with no time zone, and \
                 there were no login records to measure it from. We assumed {zone}, which Meta \
                 used in the export we checked; hours may be off if yours differs."
            )
        });
        notes.push("Reply speed is skipped because it needs times to the second.".into());
        for (key, (title, mut messages)) in h.threads {
            messages.iter_mut().for_each(|m| m.ts -= offset);
            self.threads.insert(
                key.clone(),
                Thread {
                    key,
                    title: title.unwrap_or_default(),
                    participants: Vec::new(),
                    messages,
                    group_hint: None,
                },
            );
        }
        // posts.html lists a carousel's time once per photo and posts_1 repeats
        // posts, so one timestamp is one post. Stories and reels are one record
        // each; several posted in the same minute are still separate.
        let mut post_times: HashSet<Ms> = HashSet::new();
        self.events.extend(h.events.into_iter().filter_map(|mut e| {
            e.ts -= offset;
            (e.kind != EventKind::Post || post_times.insert(e.ts)).then_some(e)
        }));
        self.sources.extend(h.sources);
    }

    fn add_thread(&mut self, key: String, v: &Value) {
        let thread = self.threads.entry(key.clone()).or_insert_with(|| Thread {
            key,
            title: String::new(),
            participants: Vec::new(),
            messages: Vec::new(),
            group_hint: None,
        });
        if thread.title.is_empty() {
            thread.title = str_at(v, "title").unwrap_or_default().to_string();
        }
        for p in array_at(v, "participants") {
            let name = p.as_str().or_else(|| str_at(p, "name"));
            if let Some(name) = name
                && !thread.participants.iter().any(|x| x == name)
            {
                thread.participants.push(name.to_string());
            }
        }
        thread
            .messages
            .extend(array_at(v, "messages").filter_map(parse_message));
    }

    pub fn finish(mut self) -> Export {
        let mut notes = Vec::new();
        let use_html = self.html.seen && !self.json_seen;
        if self.html.seen && self.json_seen {
            self.warnings
                .push("found both JSON and HTML export files; using the JSON ones".into());
        }
        let format = match (self.json_seen, use_html) {
            (true, _) => Format::Json,
            (false, true) => Format::Html,
            _ => Format::Unknown,
        };
        // Only ordering matters here, so HTML's naive times are fine as they are.
        let photos = if use_html {
            std::mem::take(&mut self.html.profile_photos)
        } else {
            std::mem::take(&mut self.profile_photos)
        };
        let owner_photo = photos.into_iter().max_by_key(|(ts, _)| *ts).map(|(_, p)| p);
        if use_html {
            self.merge_html(&mut notes);
        }
        let mut warnings = self.warnings;
        let mut threads: Vec<Thread> = self.threads.into_values().collect();
        for t in &mut threads {
            t.messages.sort_by_key(|m| m.ts);
            t.messages.dedup();
            // Senders missing from the participant list (people who left a group).
            for m in &t.messages {
                if !m.sender.is_empty() && !t.participants.contains(&m.sender) {
                    t.participants.push(m.sender.clone());
                }
            }
        }
        threads.sort_by(|a, b| a.key.cmp(&b.key));

        let owner = detect_owner(&threads, &self.owner_hints);
        if owner.is_none() && !threads.is_empty() {
            warnings
                .push("could not tell which DM sender is you; message stats are skipped".into());
        }
        if use_html && let Some(me) = owner.as_deref() {
            classify_html_chats(&mut threads, me);
        }
        let mut events = self.events;
        events.sort_by_key(|e| e.ts);
        Export {
            owner,
            threads,
            events,
            sources: self.sources,
            warnings,
            format,
            minute_precision: use_html,
            notes,
            owner_photo,
        }
    }
}

/// HTML chats list no participants, only who spoke and the chat title. A
/// one-to-one chat is titled with the other person's name, and that person
/// can appear under several display names if they renamed during the year.
///
/// So a chat is one-to-one when its title matches a speaker, none of the other
/// names is someone with their own one-to-one chat (a real third person), and
/// the other names look like old names: they sent under 20% of the other
/// side's messages, or all of them before the title name first appears.
/// All of that person's names are then merged into the title name.
/// Everything else with two or more other speakers, or a title nobody spoke
/// under, is a group.
fn classify_html_chats(threads: &mut [Thread], owner: &str) {
    let others = |t: &Thread| -> BTreeMap<String, usize> {
        let mut by: BTreeMap<String, usize> = BTreeMap::new();
        for m in t
            .messages
            .iter()
            .filter(|m| m.sender != owner && !m.sender.is_empty())
        {
            *by.entry(m.sender.clone()).or_default() += 1;
        }
        by
    };
    // People who are the only other speaker somewhere are certainly real.
    let partners: HashSet<String> = threads
        .iter()
        .filter_map(|t| {
            let o = others(t);
            (o.len() == 1).then(|| o.into_keys().next()).flatten()
        })
        .collect();

    for t in threads.iter_mut() {
        let by = others(t);
        let total: usize = by.values().sum();
        let dm_name = match by.get(&t.title) {
            _ if by.is_empty() => None,
            Some(&n) => {
                let real_third = by.keys().any(|k| *k != t.title && partners.contains(k));
                // Messages are sorted, so the first one under the title name
                // marks when that name started being used.
                let started = t
                    .messages
                    .iter()
                    .find(|m| m.sender == t.title)
                    .map(|m| m.ts);
                let old_names_first = t
                    .messages
                    .iter()
                    .filter(|m| m.sender != owner && m.sender != t.title)
                    .all(|m| started.is_some_and(|s| m.ts <= s));
                let looks_renamed = n * 5 >= total * 4 || old_names_first;
                (by.len() == 1 || (looks_renamed && !real_third)).then(|| t.title.clone())
            }
            None if by.len() == 1 && t.title.is_empty() => by.keys().next().cloned(),
            None => {
                t.group_hint = Some(true);
                continue;
            }
        };
        match (dm_name, by.is_empty()) {
            (Some(name), _) => {
                for m in t.messages.iter_mut().filter(|m| m.sender != owner) {
                    m.sender = name.clone();
                }
                for r in t.messages.iter_mut().flat_map(|m| m.reactions.iter_mut()) {
                    if r.actor != owner && by.contains_key(&r.actor) {
                        r.actor = name.clone();
                    }
                }
                t.participants = vec![owner.to_string(), name];
                t.group_hint = Some(false);
            }
            // Only you spoke: the title names the other person.
            (None, true) => t.group_hint = Some(false),
            (None, false) => t.group_hint = Some(true),
        }
    }
}

/// Median of the measured `naive - utc` offsets, rounded to 15 minutes
/// (every real zone is a multiple). Needs three agreeing records; otherwise
/// the default is used and reported as assumed.
fn html_offset(samples: &[Ms]) -> (Ms, bool) {
    const QUARTER: Ms = 15 * 60_000;
    if samples.len() < 3 {
        return (DEFAULT_HTML_OFFSET_MS, false);
    }
    let mut s = samples.to_vec();
    s.sort_unstable();
    let median = s[s.len() / 2];
    let rounded = ((median as f64 / QUARTER as f64).round() as Ms) * QUARTER;
    if rounded.abs() > 14 * 3_600_000 {
        return (DEFAULT_HTML_OFFSET_MS, false);
    }
    (rounded, true)
}

/// `UTC−8`, `UTC+5:30`, `UTC`. Uses a real minus sign.
fn utc_label(offset: Ms) -> String {
    let mins = offset / 60_000;
    if mins == 0 {
        return "UTC".into();
    }
    let sign = if mins < 0 { "−" } else { "+" };
    let (h, m) = (mins.abs() / 60, mins.abs() % 60);
    if m == 0 {
        format!("UTC{sign}{h}")
    } else {
        format!("UTC{sign}{h}:{m:02}")
    }
}

/// Picks the display name that appears in the most threads. A name from
/// `personal_information.json` wins when it appears in any thread.
fn detect_owner(threads: &[Thread], hints: &[String]) -> Option<String> {
    let mut counts: BTreeMap<&str, usize> = BTreeMap::new();
    for t in threads {
        for p in &t.participants {
            *counts.entry(p.as_str()).or_default() += 1;
        }
    }
    if let Some(hint) = hints.iter().find(|h| counts.contains_key(h.as_str())) {
        return Some(hint.clone());
    }
    let mut ranked: Vec<(&str, usize)> = counts.into_iter().collect();
    ranked.sort_by_key(|r| std::cmp::Reverse(r.1));
    match ranked.as_slice() {
        // The owner is in (nearly) every thread; anyone tied with them is ambiguous.
        [(name, n), rest @ ..] if threads.len() >= 2 && n * 10 >= threads.len() * 8 => {
            (rest.first().map(|r| r.1) != Some(*n)).then(|| name.to_string())
        }
        _ => None,
    }
}

fn parse_message(v: &Value) -> Option<Message> {
    let ts = v
        .get("timestamp_ms")
        .and_then(as_i64)
        .or_else(|| v.get("timestamp").and_then(as_i64).map(normalize_ts))?;
    let sender = str_at(v, "sender_name").unwrap_or_default().to_string();
    let content = str_at(v, "content")
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let system = content.is_some_and(is_system_line);
    let has = |key: &str| {
        v.get(key)
            .is_some_and(|x| !x.is_null() && x != &Value::Array(vec![]))
    };

    let kind = if let Some(share) = v.get("share").filter(|s| s.is_object()) {
        MessageKind::Share(share_kind(str_at(share, "link").unwrap_or_default()))
    } else if has("photos") || has("gifs") {
        MessageKind::Photo
    } else if has("videos") {
        MessageKind::Video
    } else if has("audio_files") {
        MessageKind::Audio
    } else if has("sticker") {
        MessageKind::Sticker
    } else if content.is_some() && !system {
        MessageKind::Text
    } else {
        MessageKind::System
    };
    let reactions = array_at(v, "reactions")
        .filter_map(|r| {
            Some(Reaction {
                emoji: str_at(r, "reaction")?.to_string(),
                actor: str_at(r, "actor").unwrap_or_default().to_string(),
            })
        })
        .collect();
    Some(Message {
        ts,
        sender,
        text: content.filter(|_| !system).map(str::to_string),
        kind,
        reactions,
    })
}

pub(crate) fn is_system_line(s: &str) -> bool {
    s.ends_with(" sent an attachment.")
        || s == "Liked a message"
        || (s.starts_with("Reacted ") && s.contains(" to your message"))
        || s.ends_with(" started an audio call")
        || s.ends_with(" started a video call")
        || s.starts_with("Audio call ended")
        || s.starts_with("Video call ended")
        || s.ends_with(" missed an audio call.")
        || s.ends_with(" missed a video call.")
        || s.ends_with(" unsent a message")
}

pub(crate) fn share_kind(link: &str) -> ShareKind {
    if link.contains("/reel/") || link.contains("/reels/") {
        ShareKind::Reel
    } else if link.contains("/stories/") {
        ShareKind::Story
    } else if link.contains("instagram.com/p/") || link.contains("/p/") {
        ShareKind::Post
    } else {
        ShareKind::Link
    }
}

fn str_at<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key)?.as_str()
}

fn array_at<'a>(v: &'a Value, key: &str) -> impl Iterator<Item = &'a Value> {
    v.get(key).and_then(Value::as_array).into_iter().flatten()
}

fn as_i64(v: &Value) -> Option<i64> {
    v.as_i64()
        .or_else(|| v.as_f64().map(|f| f as i64))
        .or_else(|| v.as_str()?.trim().parse().ok())
}

fn normalize_ts(n: i64) -> Ms {
    if n.abs() >= 100_000_000_000 {
        n
    } else {
        n * 1000
    }
}

/// The record list of an event file: the root array, or every array that
/// sits directly under the root object (key names vary by version).
fn records(root: &Value) -> Box<dyn Iterator<Item = &Value> + '_> {
    match root {
        Value::Array(items) => Box::new(items.iter().filter(|v| v.is_object())),
        Value::Object(map) => Box::new(
            map.values()
                .filter_map(Value::as_array)
                .flatten()
                .filter(|v| v.is_object()),
        ),
        _ => Box::new(std::iter::empty()),
    }
}

/// Breadth-first search for the record's own timestamp, so a record-level
/// field wins over one nested in an attached media item.
fn find_ts(item: &Value) -> Option<Ms> {
    const KEYS: &[&str] = &[
        "timestamp",
        "timestamp_ms",
        "creation_timestamp",
        "taken_at",
    ];
    let mut level = vec![item];
    for _ in 0..5 {
        let mut next = Vec::new();
        for v in level {
            match v {
                Value::Object(map) => {
                    for key in KEYS {
                        if let Some(ts) = map.get(*key).and_then(as_i64).map(normalize_ts)
                            && (MIN_TS..MAX_TS).contains(&ts)
                        {
                            return Some(ts);
                        }
                    }
                    next.extend(map.values());
                }
                Value::Array(items) => next.extend(items),
                _ => {}
            }
        }
        if next.is_empty() {
            break;
        }
        level = next;
    }
    None
}

fn find_target(item: &Value) -> Option<String> {
    if let Some(t) = str_at(item, "title").filter(|t| !t.trim().is_empty()) {
        return Some(t.to_string());
    }
    if let Some(v) = item
        .get("string_list_data")
        .and_then(|l| l.get(0))
        .and_then(|d| str_at(d, "value"))
        .filter(|s| !s.trim().is_empty())
    {
        return Some(v.to_string());
    }
    labelled(item, &["Owner", "Username", "Account", "Author"], 8)
}

/// Finds a `{"label": L, "value": V}` pair, or `string_map_data: {L: {"value": V}}`,
/// anywhere under `v`.
fn labelled(v: &Value, labels: &[&str], depth: u8) -> Option<String> {
    if depth == 0 {
        return None;
    }
    match v {
        Value::Object(map) => {
            if let (Some(label), Some(value)) = (str_at(v, "label"), str_at(v, "value"))
                && labels.contains(&label)
                && !value.trim().is_empty()
            {
                return Some(value.to_string());
            }
            if let Some(smd) = map.get("string_map_data").and_then(Value::as_object) {
                for l in labels {
                    if let Some(s) = smd.get(*l).and_then(|e| str_at(e, "value"))
                        && !s.trim().is_empty()
                    {
                        return Some(s.to_string());
                    }
                }
            }
            map.values().find_map(|c| labelled(c, labels, depth - 1))
        }
        Value::Array(items) => items.iter().find_map(|c| labelled(c, labels, depth - 1)),
        _ => None,
    }
}

fn owner_names(v: &Value) -> Vec<String> {
    ["Name", "Username"]
        .iter()
        .filter_map(|l| labelled(v, &[l], 8))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_known_paths() {
        assert_eq!(
            classify("your_instagram_activity/messages/inbox/alice_123/message_2.json"),
            Some(FileKind::Messages {
                thread_key: "inbox/alice_123".into()
            })
        );
        assert_eq!(
            classify("messages/inbox/alice_123/message_1.json"),
            Some(FileKind::Messages {
                thread_key: "inbox/alice_123".into()
            })
        );
        assert_eq!(
            classify("connections/followers_and_following/followers_1.json"),
            Some(FileKind::Events(EventKind::FollowedBy))
        );
        assert_eq!(
            classify("your_instagram_activity/media/posts_1.json"),
            Some(FileKind::Events(EventKind::Post))
        );
        assert_eq!(classify("media/posts/202401/photo.jpg"), None);
        assert_eq!(
            classify("your_instagram_activity/messages/inbox/a/photos/1.json"),
            None
        );
    }

    #[test]
    fn parses_share_and_system_lines() {
        let v = serde_json::json!({
            "sender_name": "Alice", "timestamp_ms": 1_735_689_600_000_i64,
            "content": "Alice sent an attachment.",
            "share": {"link": "https://www.instagram.com/reel/abc/"}
        });
        let m = parse_message(&v).unwrap();
        assert_eq!(m.kind, MessageKind::Share(ShareKind::Reel));
        assert_eq!(m.text, None);
    }

    #[test]
    fn finds_nested_timestamps_and_labels() {
        let v = serde_json::json!({
            "timestamp": 1_735_689_600,
            "label_values": [{"label": "Owner", "dict": [{"label": "Username", "value": "bob"}]}]
        });
        assert_eq!(find_ts(&v), Some(1_735_689_600_000));
        assert_eq!(find_target(&v).as_deref(), Some("bob"));
    }

    #[test]
    fn bad_json_is_a_warning() {
        let mut b = ExportBuilder::new();
        b.add_file("your_instagram_activity/likes/liked_posts.json", b"{nope");
        let e = b.finish();
        assert_eq!(e.warnings.len(), 1);
        assert!(e.events.is_empty());
    }

    #[test]
    fn insights_are_not_your_posts() {
        for ext in ["json", "html"] {
            assert_eq!(
                classify(&format!(
                    "logged_information/past_instagram_insights/stories.{ext}"
                )),
                None
            );
            assert_eq!(
                classify(&format!(
                    "logged_information/past_instagram_insights/reels.{ext}"
                )),
                None
            );
            assert_eq!(
                classify(&format!("your_instagram_activity/media/stories.{ext}")),
                Some(FileKind::Events(EventKind::StoryPost))
            );
        }
    }

    #[test]
    fn html_files_are_classified_like_json() {
        assert_eq!(
            classify("your_instagram_activity/messages/inbox/a_1/message_3.html"),
            Some(FileKind::Messages {
                thread_key: "inbox/a_1".into()
            })
        );
        assert!(wants(
            "connections/followers_and_following/followers_1.html"
        ));
        assert!(!wants("start_here.html"));
        assert_eq!(
            classify(
                "security_and_login_information/login_and_profile_creation/logout_activity.html"
            ),
            Some(FileKind::Calibration)
        );
    }

    #[test]
    fn html_offset_needs_agreeing_samples() {
        let h = 3_600_000;
        assert_eq!(html_offset(&[]), (-8 * h, false));
        assert_eq!(html_offset(&[-8 * h, -8 * h]), (-8 * h, false));
        // Formatted times truncate seconds, so samples sit just under the hour.
        assert_eq!(
            html_offset(&[-8 * h - 59_000, -8 * h - 1_000, -8 * h - 30_000]),
            (-8 * h, true)
        );
        assert_eq!(
            html_offset(&[19_800_000, 19_800_000, 19_740_000]),
            (19_800_000, true)
        );
        assert_eq!(
            html_offset(&[60 * h, 60 * h, 60 * h]),
            (-8 * h, false),
            "absurd offsets are rejected"
        );
    }

    #[test]
    fn utc_labels() {
        assert_eq!(utc_label(-8 * 3_600_000), "UTC−8");
        assert_eq!(utc_label(19_800_000), "UTC+5:30");
        assert_eq!(utc_label(0), "UTC");
    }
}
