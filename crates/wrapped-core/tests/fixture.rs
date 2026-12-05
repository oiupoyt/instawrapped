//! End-to-end checks against the synthetic export in `tests/fixtures`.
//! Expected values are worked out by hand from `make_fixture.py`.

use std::io::{Cursor, Write};
use std::path::{Path, PathBuf};

use chrono::NaiveDate;
use wrapped_core::stats::NameCount;
use wrapped_core::{Export, ExportBuilder, Options, Wrapped, archive, compute, summary};

fn fixture_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/synthetic_export")
}

fn fixture_files() -> Vec<(String, Vec<u8>)> {
    fn walk(root: &Path, dir: &Path, out: &mut Vec<(String, Vec<u8>)>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(root, &path, out);
            } else {
                let rel = path
                    .strip_prefix(root)
                    .unwrap()
                    .to_string_lossy()
                    .replace('\\', "/");
                out.push((rel, std::fs::read(&path).unwrap()));
            }
        }
    }
    let mut out = Vec::new();
    walk(&fixture_dir(), &fixture_dir(), &mut out);
    out.sort();
    out
}

fn load() -> Export {
    let mut b = ExportBuilder::new();
    for (path, bytes) in fixture_files() {
        b.add_file(&path, &bytes);
    }
    b.finish()
}

fn year(tz: &str) -> Options {
    Options {
        start: NaiveDate::from_ymd_opt(2025, 1, 1).unwrap(),
        end: NaiveDate::from_ymd_opt(2025, 12, 31).unwrap(),
        tz: tz.into(),
        session_gap_minutes: 10,
        session_pad_minutes: 1,
    }
}

fn wrapped() -> Wrapped {
    compute(&load(), &year("Asia/Kolkata")).unwrap()
}

fn nc(name: &str, count: u32) -> NameCount {
    NameCount {
        name: name.into(),
        count,
    }
}

#[test]
fn owner_and_mojibake() {
    let e = load();
    assert_eq!(e.owner.as_deref(), Some("Kat Ö"));
    assert_eq!(e.owner_photo.as_deref(), Some("media/other/2_now.jpg"));
    let titles: Vec<&str> = e.threads.iter().map(|t| t.title.as_str()).collect();
    assert!(titles.contains(&"Alice 🌸"), "{titles:?}");
    assert_eq!(e.warnings.len(), 1, "{:?}", e.warnings);
    assert!(e.warnings[0].contains("liked_comments.json"));
}

#[test]
fn summary_lists_years() {
    let s = summary(&load(), "Asia/Kolkata").unwrap();
    assert_eq!(s.threads, 3);
    assert_eq!(s.messages, 20);
    assert_eq!(s.events, 14);
    assert_eq!(s.years, [2025, 2024, 2023]);
    assert_eq!(s.last_date.as_deref(), Some("2025-12-31"));
}

#[test]
fn dm_totals_and_top_chats() {
    let m = wrapped().messages.unwrap();
    assert_eq!((m.sent, m.received, m.chats), (10, 8, 3));
    let top: Vec<(&str, u32, u32)> = m
        .top_chats
        .iter()
        .map(|c| (c.name.as_str(), c.total, c.sent))
        .collect();
    assert_eq!(top, [("Alice 🌸", 9, 5), ("Squad", 5, 2), ("Bob", 4, 3)]);
    assert_eq!(m.most_dmed.unwrap().name, "Alice 🌸");
    let g = m.group_mvp.unwrap();
    assert_eq!((g.name.as_str(), g.total, g.sent), ("Squad", 5, 2));
}

#[test]
fn streak_counts_local_days_either_direction() {
    let s = wrapped().messages.unwrap().streak.unwrap();
    assert_eq!((s.with.as_str(), s.days), ("Alice 🌸", 4));
    assert_eq!(
        (s.start.as_str(), s.end.as_str()),
        ("2025-01-01", "2025-01-04")
    );
}

#[test]
fn first_and_last_message_use_local_time() {
    let m = wrapped().messages.unwrap();
    let first = m.first_sent.unwrap();
    assert_eq!(first.text, "happy new year 🎉🎉");
    assert_eq!(first.at, "2025-01-01T00:10");
    assert_eq!(m.last_sent.unwrap().text, "bye 2025 ✨");

    // In UTC the 00:10 IST message falls on 2024-12-31 and drops out.
    let utc = compute(&load(), &year("UTC")).unwrap().messages.unwrap();
    assert_eq!(utc.first_sent.unwrap().text, "lol that reel 😂");
}

#[test]
fn shares_and_reels() {
    let s = wrapped().messages.unwrap().shares.unwrap();
    assert_eq!(
        (s.reels_received, s.reels_sent, s.posts_received),
        (4, 0, 1)
    );
    assert_eq!(s.top_reel_sender, Some(nc("Alice 🌸", 3)));
}

#[test]
fn text_stats() {
    let m = wrapped().messages.unwrap();
    assert_eq!(m.top_emoji, [nc("🎉", 2), nc("✨", 1), nc("😂", 1)]);
    assert_eq!(m.top_words, [nc("taco", 3), nc("night", 2)]);
    assert_eq!(m.distinct_words, 16);
    assert_eq!(m.characters_typed, 98);
    assert_eq!(m.longest_message_chars, 17);
    assert_eq!(m.laughs, 1);
    assert_eq!(m.double_texts, 2);
}

#[test]
fn reactions_media_and_social() {
    let m = wrapped().messages.unwrap();
    let r = m.reactions.unwrap();
    assert_eq!((r.given, r.received), (1, 1));
    assert_eq!(r.top_given, Some(nc("❤", 1)));
    assert_eq!(
        (m.media_sent.photos, m.media_sent.videos, m.media_sent.voice),
        (1, 0, 1)
    );
    assert_eq!(m.night_partner, Some(nc("Alice 🌸", 2)));
    assert_eq!(m.reply_time, None, "only 3 replies, below the 5 needed");
    let s = m.starter.unwrap();
    assert_eq!((s.conversations, s.started_by_you), (7, 4));
}

#[test]
fn activity_patterns() {
    let a = wrapped().activity.unwrap();
    assert_eq!(a.actions, 19);
    assert_eq!(a.busiest_day, nc("2025-02-01", 3));
    assert_eq!(a.peak_hour, 8);
    assert_eq!(a.hourly.iter().sum::<u32>(), 19);
    assert_eq!((a.hourly[8], a.hourly[12], a.hourly[21]), (3, 3, 3));
    assert_eq!(a.night_owl_percent, 10.5);
    assert_eq!(a.busiest_month, nc("2025-01", 6));
    assert_eq!(a.monthly.len(), 12);
    assert_eq!(a.day_start_median_minute, Some(782));
    assert_eq!(a.heatmap.iter().flatten().sum::<u32>(), 19);
}

#[test]
fn time_spent_is_a_labelled_estimate() {
    let t = wrapped().time_spent.unwrap();
    assert!(t.estimate);
    assert_eq!((t.method.gap_minutes, t.method.pad_minutes), (10, 1));
    assert_eq!(
        (t.sessions, t.total_minutes, t.longest_session_minutes),
        (16, 32, 11)
    );
    assert_eq!(t.most_in_one_day, nc("2025-07-04", 12));
    assert_eq!(t.days_covered, 365);
    assert_eq!(
        (t.per_day_minutes, t.per_week_minutes, t.per_month_minutes),
        (0.1, 0.6, 2.7)
    );
}

#[test]
fn content_counts_distinguish_missing_from_zero() {
    let c = wrapped().content.unwrap();
    assert_eq!(c.likes, Some(3));
    assert_eq!(c.comment_likes, None, "file is corrupt, so unknown");
    assert_eq!(
        (c.comments, c.saves, c.stories_posted, c.posts),
        (Some(1), Some(1), Some(1), Some(1))
    );
    assert_eq!(c.reels_posted, None);
    assert_eq!(c.top_liked_accounts, [nc("natgeo", 2), nc("nasa", 1)]);
}

#[test]
fn follows_by_month() {
    let f = wrapped().follows.unwrap();
    assert_eq!((f.followed, f.followers_gained), (Some(2), Some(2)));
    let by = f.followers_by_month.unwrap();
    assert_eq!(
        (by[0].count, by[2].count, by[2].name.as_str()),
        (1, 1, "2025-03")
    );
}

#[test]
fn empty_range_drops_every_slide() {
    let mut o = year("Asia/Kolkata");
    o.start = NaiveDate::from_ymd_opt(2020, 1, 1).unwrap();
    o.end = NaiveDate::from_ymd_opt(2020, 12, 31).unwrap();
    let w = compute(&load(), &o).unwrap();
    assert!(w.messages.is_none() && w.activity.is_none() && w.time_spent.is_none());
    // The like and follow files exist, so counts are a real zero, not unknown.
    assert_eq!(w.content.unwrap().likes, Some(0));
}

#[test]
fn partial_export_without_messages() {
    let mut b = ExportBuilder::new();
    for (path, bytes) in fixture_files()
        .into_iter()
        .filter(|(p, _)| p.contains("likes/"))
    {
        b.add_file(&path, &bytes);
    }
    let w = compute(&b.finish(), &year("Asia/Kolkata")).unwrap();
    assert!(w.messages.is_none() && w.follows.is_none());
    assert_eq!(w.activity.unwrap().actions, 3);
    assert!(
        w.warnings
            .iter()
            .any(|x| x.contains("sent DMs are not counted"))
    );
}

#[test]
fn rejects_bad_options() {
    assert!(compute(&load(), &year("Not/AZone")).is_err());
    let mut o = year("UTC");
    std::mem::swap(&mut o.start, &mut o.end);
    assert!(compute(&load(), &o).is_err());
}

fn zip_of(files: &[(String, Vec<u8>)], prefix: &str) -> Vec<u8> {
    let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let opts = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    for (path, bytes) in files {
        w.start_file(format!("{prefix}{path}"), opts).unwrap();
        w.write_all(bytes).unwrap();
    }
    w.finish().unwrap().into_inner()
}

#[test]
fn zip_and_split_zips_match_folder() {
    let files = fixture_files();
    let expected = wrapped();

    let mut b = ExportBuilder::new();
    let read = archive::add_zip(&mut b, Cursor::new(zip_of(&files, ""))).unwrap();
    assert_eq!(read, 15, "media and unknown files are skipped");
    assert_eq!(
        compute(&b.finish(), &year("Asia/Kolkata")).unwrap(),
        expected
    );

    // Meta splits big exports into parts; a thread can span two of them.
    let (a, rest): (Vec<_>, Vec<_>) = files
        .into_iter()
        .partition(|(p, _)| p.ends_with("message_1.json"));
    let mut b = ExportBuilder::new();
    archive::add_zip(&mut b, Cursor::new(zip_of(&a, "instagram-kat-part1/"))).unwrap();
    archive::add_zip(&mut b, Cursor::new(zip_of(&rest, ""))).unwrap();
    assert_eq!(
        compute(&b.finish(), &year("Asia/Kolkata")).unwrap(),
        expected
    );
}

#[test]
fn not_a_zip_is_an_error() {
    let mut b = ExportBuilder::new();
    assert!(archive::add_zip(&mut b, Cursor::new(b"hello".to_vec())).is_err());
}
