//! Turns an [`Export`] into the numbers shown on the slides.
//!
//! Every section is an `Option`: `None` means the export cannot support it
//! for the chosen range, and the frontend drops that slide.

use std::collections::{BTreeMap, HashMap};

use chrono::{Datelike, NaiveDate};
use serde::{Deserialize, Serialize};

use crate::clock::Clock;
use crate::dm::{self, MessageStats};
use crate::model::{EventKind, Export, Format, MessageKind, Ms};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Options {
    pub start: NaiveDate,
    /// Inclusive.
    pub end: NaiveDate,
    /// IANA zone, normally the browser's.
    pub tz: String,
    #[serde(default = "default_gap")]
    pub session_gap_minutes: u32,
    #[serde(default = "default_pad")]
    pub session_pad_minutes: u32,
}

fn default_gap() -> u32 {
    10
}
fn default_pad() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Wrapped {
    pub range: RangeOut,
    pub owner: Option<String>,
    pub messages: Option<MessageStats>,
    pub activity: Option<Activity>,
    pub time_spent: Option<TimeSpent>,
    pub content: Option<Content>,
    pub follows: Option<Follows>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RangeOut {
    pub start: String,
    pub end: String,
    pub tz: String,
    pub days: u32,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NameCount {
    pub name: String,
    pub count: u32,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Activity {
    /// Everything you did: sent DMs, likes, comments, saves, posts, follows...
    pub actions: u32,
    pub busiest_day: NameCount,
    pub hourly: [u32; 24],
    pub peak_hour: u8,
    /// `[weekday Mon=0][hour]`.
    pub heatmap: [[u32; 24]; 7],
    pub weekdays: [u32; 7],
    /// Share of actions between 00:00 and 04:59, 0..=100.
    pub night_owl_percent: f64,
    pub monthly: Vec<NameCount>,
    pub busiest_month: NameCount,
    /// Median time of your first action on days with activity after 05:00, minutes past midnight.
    pub day_start_median_minute: Option<u16>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TimeSpent {
    pub estimate: bool,
    pub method: Method,
    pub total_minutes: u32,
    pub sessions: u32,
    pub longest_session_minutes: u32,
    pub most_in_one_day: NameCount,
    /// Days between the first and last timestamp in the export that fall in range.
    pub days_covered: u32,
    pub per_day_minutes: f64,
    pub per_week_minutes: f64,
    pub per_month_minutes: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Method {
    pub gap_minutes: u32,
    pub pad_minutes: u32,
    pub counted: Vec<&'static str>,
    /// Timestamps were only to the minute (HTML export).
    pub minute_precision: bool,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Content {
    pub likes: Option<u32>,
    pub comment_likes: Option<u32>,
    pub comments: Option<u32>,
    pub saves: Option<u32>,
    pub stories_posted: Option<u32>,
    pub posts: Option<u32>,
    pub reels_posted: Option<u32>,
    pub story_interactions: Option<u32>,
    pub searches: Option<u32>,
    pub top_liked_accounts: Vec<NameCount>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Follows {
    pub followed: Option<u32>,
    pub followers_gained: Option<u32>,
    /// One entry per month in range: `{name: "2025-01", count}`.
    pub followed_by_month: Option<Vec<NameCount>>,
    pub followers_by_month: Option<Vec<NameCount>>,
}

/// Overview used to build the range picker before any stats are computed.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub owner: Option<String>,
    pub threads: u32,
    pub messages: u32,
    pub events: u32,
    pub first_date: Option<String>,
    pub last_date: Option<String>,
    pub years: Vec<i32>,
    pub warnings: Vec<String>,
    /// `json`, `html` or `unknown`.
    pub format: &'static str,
    /// How the data was read, shown before the story (e.g. HTML time zone).
    pub notes: Vec<String>,
    /// Path inside the export of your current profile photo, if it has one.
    pub owner_photo: Option<String>,
}

#[derive(Default)]
pub(crate) struct Tally(HashMap<String, u32>);

impl Tally {
    pub fn add(&mut self, key: String) {
        *self.0.entry(key).or_default() += 1;
    }
    pub fn extend(&mut self, keys: impl Iterator<Item = String>) {
        keys.for_each(|k| self.add(k));
    }
    pub fn total(&self) -> u32 {
        self.0.values().sum()
    }
    /// Highest counts first; ties broken alphabetically so output is stable.
    pub fn top(&self, n: usize) -> Vec<NameCount> {
        let mut v: Vec<NameCount> = self
            .0
            .iter()
            .map(|(k, &c)| NameCount {
                name: k.clone(),
                count: c,
            })
            .collect();
        v.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.name.cmp(&b.name)));
        v.truncate(n);
        v
    }
}

pub(crate) fn median(mut v: Vec<Ms>) -> Ms {
    v.sort_unstable();
    let n = v.len();
    if n == 0 {
        0
    } else if n % 2 == 1 {
        v[n / 2]
    } else {
        (v[n / 2 - 1] + v[n / 2]) / 2
    }
}

fn all_timestamps(export: &Export) -> impl Iterator<Item = Ms> + '_ {
    export
        .threads
        .iter()
        .flat_map(|t| t.messages.iter().map(|m| m.ts))
        .chain(export.events.iter().map(|e| e.ts))
}

pub fn summary(export: &Export, tz: &str) -> Result<Summary, String> {
    let clock = Clock::new(tz)?;
    let mut years = std::collections::BTreeSet::new();
    let (mut first, mut last) = (None::<Ms>, None::<Ms>);
    for ts in all_timestamps(export) {
        first = Some(first.map_or(ts, |f| f.min(ts)));
        last = Some(last.map_or(ts, |l| l.max(ts)));
        if let Some(d) = clock.date(ts) {
            years.insert(d.year());
        }
    }
    let date = |ts: Option<Ms>| ts.and_then(|t| clock.date(t)).map(|d| d.to_string());
    Ok(Summary {
        owner: export.owner.clone(),
        threads: export.threads.len() as u32,
        messages: export.threads.iter().map(|t| t.messages.len() as u32).sum(),
        events: export.events.len() as u32,
        first_date: date(first),
        last_date: date(last),
        years: years.into_iter().rev().collect(),
        warnings: export.warnings.clone(),
        format: match export.format {
            Format::Json => "json",
            Format::Html => "html",
            Format::Unknown => "unknown",
        },
        notes: export.notes.clone(),
        owner_photo: export.owner_photo.clone(),
    })
}

pub fn compute(export: &Export, opts: &Options) -> Result<Wrapped, String> {
    let clock = Clock::new(&opts.tz)?;
    if opts.end < opts.start {
        return Err("range end is before its start".into());
    }
    let (lo, hi) = clock.range_ms(opts.start, opts.end);
    let in_range = |ts: Ms| (lo..hi).contains(&ts);

    // Everything the owner did, used for activity patterns and time spent.
    let mut own: Vec<Ms> = export
        .events
        .iter()
        .filter(|e| e.kind.is_own_action() && in_range(e.ts))
        .map(|e| e.ts)
        .collect();
    if let Some(owner) = export.owner.as_deref() {
        own.extend(
            export
                .threads
                .iter()
                .flat_map(|t| &t.messages)
                .filter(|m| m.sender == owner && m.kind != MessageKind::System && in_range(m.ts))
                .map(|m| m.ts),
        );
    }
    own.sort_unstable();

    let months = month_keys(opts.start, opts.end);
    let mut warnings = export.warnings.clone();
    if export.owner.is_none() {
        warnings.push("sent DMs are not counted in activity or time spent".into());
    }
    Ok(Wrapped {
        range: RangeOut {
            start: opts.start.to_string(),
            end: opts.end.to_string(),
            tz: clock.name().to_string(),
            days: (opts.end - opts.start).num_days() as u32 + 1,
        },
        owner: export.owner.clone(),
        messages: dm::compute(export, &clock, lo, hi),
        activity: activity(&own, &clock, &months),
        time_spent: time_spent(export, &own, &clock, opts, lo, hi),
        content: content(export, lo, hi),
        follows: follows(export, &clock, &months, lo, hi),
        warnings,
    })
}

fn month_keys(start: NaiveDate, end: NaiveDate) -> Vec<String> {
    let mut out = Vec::new();
    let (mut y, mut m) = (start.year(), start.month());
    while (y, m) <= (end.year(), end.month()) {
        out.push(format!("{y:04}-{m:02}"));
        (y, m) = if m == 12 { (y + 1, 1) } else { (y, m + 1) };
    }
    out
}

fn month_key(d: NaiveDate) -> String {
    format!("{:04}-{:02}", d.year(), d.month())
}

fn by_month(ts: impl Iterator<Item = Ms>, clock: &Clock, months: &[String]) -> Vec<NameCount> {
    let mut counts: BTreeMap<String, u32> = months.iter().map(|m| (m.clone(), 0)).collect();
    for t in ts {
        if let Some(c) = clock.date(t).and_then(|d| counts.get_mut(&month_key(d))) {
            *c += 1;
        }
    }
    counts
        .into_iter()
        .map(|(name, count)| NameCount { name, count })
        .collect()
}

fn activity(own: &[Ms], clock: &Clock, months: &[String]) -> Option<Activity> {
    if own.is_empty() {
        return None;
    }
    let mut hourly = [0u32; 24];
    let mut heatmap = [[0u32; 24]; 7];
    let mut weekdays = [0u32; 7];
    let mut days: BTreeMap<NaiveDate, u32> = BTreeMap::new();
    let mut first_of_day: BTreeMap<NaiveDate, u16> = BTreeMap::new();
    let mut night = 0u32;
    for l in own.iter().filter_map(|&t| clock.local(t)) {
        hourly[l.hour as usize] += 1;
        heatmap[l.weekday as usize][l.hour as usize] += 1;
        weekdays[l.weekday as usize] += 1;
        *days.entry(l.date).or_default() += 1;
        if l.hour < 5 {
            night += 1;
        } else {
            first_of_day
                .entry(l.date)
                .and_modify(|m| *m = (*m).min(l.minute_of_day))
                .or_insert(l.minute_of_day);
        }
    }
    let (busy_date, busy_count) = days
        .iter()
        .max_by(|a, b| a.1.cmp(b.1).then_with(|| b.0.cmp(a.0)))
        .map(|(d, c)| (*d, *c))?;
    let peak_hour = (0..24).max_by_key(|&h| (hourly[h], std::cmp::Reverse(h)))? as u8;
    let monthly = by_month(own.iter().copied(), clock, months);
    let busiest_month = monthly
        .iter()
        .max_by(|a, b| a.count.cmp(&b.count).then_with(|| b.name.cmp(&a.name)))?
        .clone();
    let starts: Vec<Ms> = first_of_day.values().map(|&m| Ms::from(m)).collect();
    Some(Activity {
        actions: own.len() as u32,
        busiest_day: NameCount {
            name: busy_date.to_string(),
            count: busy_count,
        },
        hourly,
        peak_hour,
        heatmap,
        weekdays,
        night_owl_percent: round1(f64::from(night) * 100.0 / own.len() as f64),
        monthly,
        busiest_month,
        day_start_median_minute: (starts.len() >= 7).then(|| median(starts) as u16),
    })
}

fn round1(x: f64) -> f64 {
    (x * 10.0).round() / 10.0
}

/// Sessions are runs of your own actions no more than `gap` apart. Each
/// session counts from its first to its last action plus `pad`, so a lone
/// like counts as `pad` minutes. Passive scrolling leaves no trace and is
/// not counted, so this is a lower-bound estimate, never screen time.
fn time_spent(
    export: &Export,
    own: &[Ms],
    clock: &Clock,
    opts: &Options,
    lo: Ms,
    hi: Ms,
) -> Option<TimeSpent> {
    let gap = Ms::from(opts.session_gap_minutes) * 60_000;
    let pad = Ms::from(opts.session_pad_minutes) * 60_000;
    let mut sessions: Vec<(Ms, Ms)> = Vec::new();
    for &t in own {
        match sessions.last_mut() {
            Some((_, end)) if t - *end <= gap => *end = t,
            _ => sessions.push((t, t)),
        }
    }
    if sessions.len() < 3 {
        return None;
    }
    let mut per_day: BTreeMap<NaiveDate, Ms> = BTreeMap::new();
    let mut total: Ms = 0;
    let mut longest: Ms = 0;
    for &(s, e) in &sessions {
        let len = e - s + pad;
        total += len;
        longest = longest.max(len);
        if let Some(d) = clock.date(s) {
            *per_day.entry(d).or_default() += len;
        }
    }
    let (max_date, max_ms) = per_day
        .iter()
        .max_by(|a, b| a.1.cmp(b.1).then_with(|| b.0.cmp(a.0)))?;

    // Average over the part of the range the export actually covers.
    let first = all_timestamps(export).min()?.max(lo);
    let last = all_timestamps(export).max()?.min(hi - 1);
    let days_covered = match (clock.date(first), clock.date(last)) {
        (Some(a), Some(b)) if b >= a => (b - a).num_days() as u32 + 1,
        _ => return None,
    };
    let minutes = |ms: Ms| (ms / 60_000) as u32;
    let per_day_minutes = total as f64 / 60_000.0 / f64::from(days_covered);
    let mut counted = vec![
        "likes",
        "comments",
        "saves",
        "posts and stories you shared",
        "story replies and reactions",
        "follows",
        "searches",
    ];
    if export.owner.is_some() {
        counted.insert(0, "DMs you sent");
    }
    Some(TimeSpent {
        estimate: true,
        method: Method {
            gap_minutes: opts.session_gap_minutes,
            pad_minutes: opts.session_pad_minutes,
            counted,
            minute_precision: export.minute_precision,
        },
        total_minutes: minutes(total),
        sessions: sessions.len() as u32,
        longest_session_minutes: minutes(longest),
        most_in_one_day: NameCount {
            name: max_date.to_string(),
            count: minutes(*max_ms),
        },
        days_covered,
        per_day_minutes: round1(per_day_minutes),
        per_week_minutes: round1(per_day_minutes * 7.0),
        per_month_minutes: round1(per_day_minutes * 365.25 / 12.0),
    })
}

fn content(export: &Export, lo: Ms, hi: Ms) -> Option<Content> {
    let count = |kind: EventKind| {
        export.sources.contains(&kind).then(|| {
            export
                .events
                .iter()
                .filter(|e| e.kind == kind && (lo..hi).contains(&e.ts))
                .count() as u32
        })
    };
    let mut liked = Tally::default();
    liked.extend(
        export
            .events
            .iter()
            .filter(|e| e.kind == EventKind::Like && (lo..hi).contains(&e.ts))
            .filter_map(|e| e.target.clone()),
    );
    let c = Content {
        likes: count(EventKind::Like),
        comment_likes: count(EventKind::CommentLike),
        comments: count(EventKind::Comment),
        saves: count(EventKind::Save),
        stories_posted: count(EventKind::StoryPost),
        posts: count(EventKind::Post),
        reels_posted: count(EventKind::ReelPost),
        story_interactions: count(EventKind::StoryInteraction),
        searches: count(EventKind::Search),
        top_liked_accounts: liked.top(5),
    };
    (c != Content::default()).then_some(c)
}

fn follows(export: &Export, clock: &Clock, months: &[String], lo: Ms, hi: Ms) -> Option<Follows> {
    let series = |kind: EventKind| {
        export.sources.contains(&kind).then(|| {
            by_month(
                export
                    .events
                    .iter()
                    .filter(|e| e.kind == kind && (lo..hi).contains(&e.ts))
                    .map(|e| e.ts),
                clock,
                months,
            )
        })
    };
    let followed_by_month = series(EventKind::Follow);
    let followers_by_month = series(EventKind::FollowedBy);
    let sum = |s: &Option<Vec<NameCount>>| s.as_ref().map(|v| v.iter().map(|m| m.count).sum());
    let f = Follows {
        followed: sum(&followed_by_month),
        followers_gained: sum(&followers_by_month),
        followed_by_month,
        followers_by_month,
    };
    (f.followed.is_some() || f.followers_gained.is_some()).then_some(f)
}
