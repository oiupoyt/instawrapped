//! End-to-end checks for the HTML export format, against the made-up export in
//! `tests/fixtures/synthetic_html_export` (see `make_html_fixture.py`).
//! Times there were chosen in Asia/Kolkata and written in Meta's UTC-8.

use std::path::{Path, PathBuf};

use chrono::NaiveDate;
use wrapped_core::model::{EventKind, Format};
use wrapped_core::stats::NameCount;
use wrapped_core::{Export, ExportBuilder, Options, Wrapped, compute, summary};

fn dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/synthetic_html_export")
}

fn files() -> Vec<(String, Vec<u8>)> {
    fn walk(root: &Path, d: &Path, out: &mut Vec<(String, Vec<u8>)>) {
        for e in std::fs::read_dir(d).unwrap() {
            let p = e.unwrap().path();
            if p.is_dir() {
                walk(root, &p, out);
            } else {
                let rel = p
                    .strip_prefix(root)
                    .unwrap()
                    .to_string_lossy()
                    .replace('\\', "/");
                out.push((rel, std::fs::read(&p).unwrap()));
            }
        }
    }
    let mut out = Vec::new();
    walk(&dir(), &dir(), &mut out);
    out.sort();
    out
}

fn load_where(keep: impl Fn(&str) -> bool) -> Export {
    let mut b = ExportBuilder::new();
    for (p, bytes) in files().into_iter().filter(|(p, _)| keep(p)) {
        b.add_file(&p, &bytes);
    }
    b.finish()
}

fn load() -> Export {
    load_where(|_| true)
}

fn year() -> Options {
    Options {
        start: NaiveDate::from_ymd_opt(2025, 1, 1).unwrap(),
        end: NaiveDate::from_ymd_opt(2025, 12, 31).unwrap(),
        tz: "Asia/Kolkata".into(),
        session_gap_minutes: 10,
        session_pad_minutes: 1,
    }
}

fn wrapped() -> Wrapped {
    compute(&load(), &year()).unwrap()
}

fn nc(name: &str, count: u32) -> NameCount {
    NameCount {
        name: name.into(),
        count,
    }
}

#[test]
fn recognised_as_html_with_owner() {
    let e = load();
    assert_eq!(e.format, Format::Html);
    assert!(e.minute_precision);
    assert_eq!(e.owner.as_deref(), Some("_kat"));
    assert_eq!(e.threads.len(), 6);
}

#[test]
fn owner_photo_is_the_newest_profile_photo() {
    let e = load();
    assert_eq!(e.owner_photo.as_deref(), Some("media/other/222_now.png"));
    assert_eq!(
        summary(&e, "UTC").unwrap().owner_photo.as_deref(),
        Some("media/other/222_now.png")
    );
    assert!(wrapped_core::wants(
        "your_instagram_activity/media/profile_photos.html"
    ));
}

fn zip_with(prefix: &str) -> Vec<u8> {
    use std::io::Write;
    let mut w = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let opts = zip::write::SimpleFileOptions::default();
    for (p, bytes) in files() {
        w.start_file(format!("{prefix}{p}"), opts).unwrap();
        w.write_all(&bytes).unwrap();
    }
    w.finish().unwrap().into_inner()
}

#[test]
fn owner_photo_bytes_come_out_of_the_zip() {
    let png = std::fs::read(dir().join("media/other/222_now.png")).unwrap();
    for prefix in ["", "instagram-kat-2026/"] {
        let got = wrapped_core::archive::read_image(
            std::io::Cursor::new(zip_with(prefix)),
            "media/other/222_now.png",
        );
        assert_eq!(got.as_deref(), Some(png.as_slice()), "prefix {prefix:?}");
    }
    let zip = zip_with("");
    let read = |p: &str| wrapped_core::archive::read_image(std::io::Cursor::new(zip.clone()), p);
    assert_eq!(read("media/other/missing.png"), None);
    assert_eq!(
        read("personal_information/personal_information/personal_information.html"),
        None,
        "images only"
    );
    assert_eq!(read("../media/other/222_now.png"), None);
}

#[test]
fn zone_is_measured_from_login_records() {
    let s = summary(&load(), "Asia/Kolkata").unwrap();
    assert_eq!(s.format, "html");
    assert!(
        s.notes
            .iter()
            .any(|n| n.contains("UTC−8") && n.contains("login")),
        "{:?}",
        s.notes
    );
}

#[test]
fn zone_falls_back_to_utc_minus_8_without_login_records() {
    let e = load_where(|p| !p.contains("login_and_profile_creation"));
    let s = summary(&e, "Asia/Kolkata").unwrap();
    assert!(
        s.notes.iter().any(|n| n.contains("assumed UTC−8")),
        "{:?}",
        s.notes
    );
    // Same result as measuring, because this export really is UTC-8.
    let w = compute(&e, &year()).unwrap();
    assert_eq!(
        w.messages.unwrap().first_sent.unwrap().at,
        "2025-01-01T00:10"
    );
}

#[test]
fn first_message_lands_in_local_time() {
    let m = wrapped().messages.unwrap();
    let first = m.first_sent.unwrap();
    assert_eq!(
        (first.text.as_str(), first.at.as_str()),
        ("happy new year 🎉", "2025-01-01T00:10")
    );
    let last = m.last_sent.unwrap();
    assert_eq!((last.text.as_str(), last.to.as_str()), ("me", "squad 🎉"));
}

#[test]
fn chats_and_group_detection() {
    let m = wrapped().messages.unwrap();
    assert_eq!((m.sent, m.received, m.chats), (7, 10, 6));
    let top: Vec<(&str, bool, u32)> = m
        .top_chats
        .iter()
        .map(|c| (c.name.as_str(), c.is_group, c.total))
        .collect();
    // nikhil 1: title wrapped in invisible marks, still a DM.
    // dev: one person under two display names, still a DM, one chat.
    // sam: titled after a member, but carol is a real third person: group.
    // squad: only two speakers, but a group title: group.
    assert_eq!(
        top,
        [
            ("nikhil 1", false, 8),
            ("dev", false, 3),
            ("sam", true, 2),
            ("squad 🎉", true, 2),
            ("carol", false, 1),
        ]
    );
    let g = m.group_mvp.unwrap();
    assert_eq!((g.name.as_str(), g.total, g.sent), ("sam", 2, 0));
}

#[test]
fn renamed_person_is_merged_into_one_dm() {
    let e = load();
    let dev = e.threads.iter().find(|t| t.title == "dev").unwrap();
    assert!(!dev.is_group());
    let senders: std::collections::BTreeSet<&str> =
        dev.messages.iter().map(|m| m.sender.as_str()).collect();
    assert_eq!(senders, ["_kat", "dev"].into_iter().collect());
    let nik = e.threads.iter().find(|t| t.key.contains("nikhil")).unwrap();
    assert_eq!(
        nik.title, "nikhil 1",
        "invisible marks are stripped from titles"
    );
}

#[test]
fn message_kinds_text_and_reactions() {
    let m = wrapped().messages.unwrap();
    let s = m.shares.unwrap();
    assert_eq!(
        (s.reels_received, s.top_reel_sender),
        (1, Some(nc("nikhil 1", 1)))
    );
    assert_eq!(
        (m.media_sent.photos, m.media_sent.videos, m.media_sent.voice),
        (1, 0, 1)
    );
    let r = m.reactions.unwrap();
    assert_eq!((r.given, r.received, r.top_given), (1, 0, Some(nc("❤", 1))));
    // "line one\nline two" stays one message; the reel caption is not counted.
    assert_eq!(m.top_words, [nc("line", 2)]);
    // The group title "squad 🎉" is not something the owner typed.
    assert_eq!(m.top_emoji, [nc("🎉", 1)]);
    assert!(!m.top_words.iter().any(|w| w.name == "caption"));
}

#[test]
fn entities_are_decoded() {
    let e = load();
    let t = e.threads.iter().find(|t| t.title == "nikhil 1").unwrap();
    assert!(
        t.messages
            .iter()
            .any(|m| m.text.as_deref() == Some("same & you 😂"))
    );
}

#[test]
fn same_minute_messages_keep_their_order() {
    let e = load();
    let t = e.threads.iter().find(|t| t.title == "nikhil 1").unwrap();
    let texts: Vec<&str> = t
        .messages
        .iter()
        .filter_map(|m| m.text.as_deref())
        .take(3)
        .collect();
    assert_eq!(texts, ["happy new year 🎉", "same & you 😂", "and this"]);
}

#[test]
fn streak_night_and_reply_time() {
    let m = wrapped().messages.unwrap();
    let s = m.streak.unwrap();
    assert_eq!(
        (s.with.as_str(), s.days, s.start.as_str()),
        ("nikhil 1", 4, "2025-01-01")
    );
    assert_eq!(m.night_partner, Some(nc("nikhil 1", 3)));
    assert_eq!(
        m.reply_time, None,
        "minute-precision times cannot measure reply speed"
    );
}

#[test]
fn events_posts_dedupe_and_insights_ignored() {
    let e = load();
    assert_eq!(
        e.events
            .iter()
            .filter(|x| x.kind == EventKind::Post)
            .count(),
        1,
        "carousel photos are one post"
    );
    // Three stories, two of them in the same minute; the insights page is not counted.
    assert_eq!(
        e.events
            .iter()
            .filter(|x| x.kind == EventKind::StoryPost)
            .count(),
        3
    );
    let c = wrapped().content.unwrap();
    assert_eq!(
        (c.likes, c.posts, c.stories_posted),
        (Some(2), Some(1), Some(3))
    );
    assert_eq!(c.top_liked_accounts, [nc("natgeo", 2)]);
    let f = wrapped().follows.unwrap();
    assert_eq!((f.followed, f.followers_gained), (Some(1), Some(2)));
}

#[test]
fn activity_counts_own_actions() {
    let a = wrapped().activity.unwrap();
    // 7 sent messages + 2 likes + 1 follow + 1 post + 3 stories.
    assert_eq!(a.actions, 14);
    let t = wrapped().time_spent.unwrap();
    assert!(t.method.minute_precision);
}

#[test]
fn json_wins_when_both_formats_are_dropped() {
    let mut b = ExportBuilder::new();
    for (p, bytes) in files() {
        b.add_file(&p, &bytes);
    }
    b.add_file(
        "your_instagram_activity/likes/liked_posts.json",
        br#"{"likes_media_likes":[{"title":"x","string_list_data":[{"timestamp":1738376000}]}]}"#,
    );
    let e = b.finish();
    assert_eq!(e.format, Format::Json);
    assert!(e.threads.is_empty());
    assert!(e.warnings.iter().any(|w| w.contains("both JSON and HTML")));
}
