//! Checks how a real export parses without printing anything private:
//!   cargo run --release -p wrapped-core --example summarize -- export.zip [tz] [year]
//! Prints counts, which slide groups have data, and notes. No names, no
//! message text, no accounts.

use std::collections::BTreeMap;
use std::fs::File;
use std::io::BufReader;

use chrono::NaiveDate;
use wrapped_core::{ExportBuilder, Options, archive, compute, summary};

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args
        .next()
        .expect("usage: summarize <export.zip> [tz] [year]");
    let tz = args.next().unwrap_or_else(|| "UTC".into());
    let year: i32 = args.next().map_or(2026, |y| y.parse().expect("year"));

    let t0 = std::time::Instant::now();
    let mut b = ExportBuilder::new();
    let read = archive::add_zip(&mut b, BufReader::new(File::open(&path).expect("open zip")))
        .expect("zip");
    let e = b.finish();
    println!(
        "read {read} files in {:.1}s, format {:?}",
        t0.elapsed().as_secs_f64(),
        e.format
    );
    println!("owner detected: {}", e.owner.is_some());
    let groups = e.threads.iter().filter(|t| t.is_group()).count();
    println!(
        "threads: {} ({groups} group), messages: {}",
        e.threads.len(),
        e.threads.iter().map(|t| t.messages.len()).sum::<usize>()
    );
    let mut kinds: BTreeMap<String, usize> = BTreeMap::new();
    for ev in &e.events {
        *kinds.entry(format!("{:?}", ev.kind)).or_default() += 1;
    }
    println!("events by kind: {kinds:?}");
    let s = summary(&e, &tz).expect("tz");
    println!("years: {:?}, warnings: {}", s.years, s.warnings.len());
    for n in &s.notes {
        println!("note: {n}");
    }

    let w = compute(
        &e,
        &Options {
            start: NaiveDate::from_ymd_opt(year, 1, 1).unwrap(),
            end: NaiveDate::from_ymd_opt(year, 12, 31).unwrap(),
            tz,
            session_gap_minutes: 10,
            session_pad_minutes: 1,
        },
    )
    .expect("compute");
    println!("--- {year} ---");
    if let Some(m) = &w.messages {
        println!(
            "messages: sent {} received {} chats {} | top chat {} msgs | streak {:?} days | shares {:?} reels received | emoji {} words {} | reactions {:?} | media {:?} | reply time {}",
            m.sent,
            m.received,
            m.chats,
            m.most_dmed.as_ref().map_or(0, |c| c.total),
            m.streak.as_ref().map(|s| s.days),
            m.shares.as_ref().map(|s| s.reels_received),
            m.top_emoji.len(),
            m.top_words.len(),
            m.reactions.as_ref().map(|r| (r.given, r.received)),
            (m.media_sent.photos, m.media_sent.videos, m.media_sent.voice),
            m.reply_time.is_some(),
        );
    } else {
        println!("messages: none");
    }
    if let Some(a) = &w.activity {
        println!(
            "activity: {} actions, peak hour {}, night owl {}%",
            a.actions, a.peak_hour, a.night_owl_percent
        );
        // People sleep: if the zone conversion is right, the quiet hours land at night.
        let max = *a.hourly.iter().max().unwrap_or(&1) as f64;
        for (h, v) in a.hourly.iter().enumerate() {
            println!(
                "  {h:02}h {:>6} {}",
                v,
                "#".repeat((*v as f64 / max * 40.0) as usize)
            );
        }
    }
    if let Some(m) = &w.messages {
        // System lines ("X sent an attachment.") must not leak into word counts.
        const SYSTEM: &[&str] = &[
            "attachment",
            "sent",
            "liked",
            "reacted",
            "message",
            "unsent",
        ];
        let leaked = m
            .top_words
            .iter()
            .any(|w| SYSTEM.contains(&w.name.as_str()));
        println!("system words in top words: {leaked}");
    }
    if let Some(t) = &w.time_spent {
        println!(
            "time spent estimate: {} min over {} sessions",
            t.total_minutes, t.sessions
        );
    }
    if let Some(c) = &w.content {
        println!(
            "content: likes {:?} comments {:?} saves {:?} stories {:?} posts {:?} reels {:?} story interactions {:?}",
            c.likes,
            c.comments,
            c.saves,
            c.stories_posted,
            c.posts,
            c.reels_posted,
            c.story_interactions
        );
        let liked: std::collections::HashSet<&str> = e
            .events
            .iter()
            .filter(|x| x.kind == wrapped_core::model::EventKind::Like)
            .filter_map(|x| x.target.as_deref())
            .collect();
        println!(
            "liked accounts: {} distinct, top-5 counts {:?}",
            liked.len(),
            c.top_liked_accounts
                .iter()
                .map(|a| a.count)
                .collect::<Vec<_>>()
        );
    }
    if let Some(f) = &w.follows {
        println!(
            "follows: followed {:?} gained {:?}",
            f.followed, f.followers_gained
        );
    }
}
