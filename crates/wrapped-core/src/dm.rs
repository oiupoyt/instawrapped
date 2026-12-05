//! DM statistics.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use serde::Serialize;

use crate::clock::Clock;
use crate::model::{Export, Message, MessageKind, Ms, ShareKind};
use crate::stats::{NameCount, Tally, median};
use crate::text;

const DOUBLE_TEXT_GAP: Ms = 15 * 60_000;
const DOUBLE_TEXT_MAX: Ms = 24 * 3_600_000;
const REPLY_WINDOW: Ms = 12 * 3_600_000;
const NEW_CONVERSATION_GAP: Ms = 6 * 3_600_000;
const NIGHT_END_HOUR: u8 = 5;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MessageStats {
    pub sent: u32,
    pub received: u32,
    pub chats: u32,
    pub top_chats: Vec<ChatStat>,
    pub most_dmed: Option<ChatStat>,
    pub streak: Option<Streak>,
    pub first_sent: Option<MessageRef>,
    pub last_sent: Option<MessageRef>,
    pub shares: Option<Shares>,
    pub top_emoji: Vec<NameCount>,
    pub top_words: Vec<NameCount>,
    pub distinct_words: u32,
    pub characters_typed: u64,
    pub longest_message_chars: u32,
    pub laughs: u32,
    pub double_texts: u32,
    pub reactions: Option<Reactions>,
    pub media_sent: MediaSent,
    pub night_partner: Option<NameCount>,
    pub reply_time: Option<ReplyTime>,
    pub starter: Option<Starter>,
    pub group_mvp: Option<GroupMvp>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChatStat {
    pub name: String,
    pub is_group: bool,
    pub total: u32,
    pub sent: u32,
    pub received: u32,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Streak {
    pub with: String,
    pub days: u32,
    pub start: String,
    pub end: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MessageRef {
    pub to: String,
    pub text: String,
    pub at: String,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Shares {
    pub reels_sent: u32,
    pub reels_received: u32,
    pub posts_sent: u32,
    pub posts_received: u32,
    pub other_sent: u32,
    pub other_received: u32,
    pub top_reel_sender: Option<NameCount>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Reactions {
    pub given: u32,
    pub received: u32,
    pub top_given: Option<NameCount>,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaSent {
    pub photos: u32,
    pub videos: u32,
    pub voice: u32,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReplyTime {
    /// Median seconds before you answer, over replies within 12 hours.
    pub your_median_seconds: u32,
    pub replies: u32,
    pub fastest_replier: Option<Replier>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Replier {
    pub name: String,
    pub median_seconds: u32,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Starter {
    pub conversations: u32,
    pub started_by_you: u32,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GroupMvp {
    pub name: String,
    pub total: u32,
    pub sent: u32,
}

/// One conversation partner (or group), merged across inbox/requests folders.
struct Chat<'a> {
    name: String,
    is_group: bool,
    msgs: Vec<&'a Message>,
}

fn chats<'a>(export: &'a Export, owner: &str, lo: Ms, hi: Ms) -> Vec<Chat<'a>> {
    let mut by_id: BTreeMap<String, Chat<'a>> = BTreeMap::new();
    for t in &export.threads {
        let (id, name) = match t.other(Some(owner)) {
            Some(other) => (format!("dm:{other}"), other.to_string()),
            None => {
                let name = if t.title.is_empty() {
                    t.participants.join(", ")
                } else {
                    t.title.clone()
                };
                (format!("group:{}", t.key), name)
            }
        };
        let chat = by_id.entry(id).or_insert_with(|| Chat {
            name,
            is_group: t.is_group(),
            msgs: Vec::new(),
        });
        chat.msgs.extend(
            t.messages
                .iter()
                .filter(|m| (lo..hi).contains(&m.ts) && m.kind != MessageKind::System),
        );
    }
    let mut out: Vec<Chat<'a>> = by_id.into_values().filter(|c| !c.msgs.is_empty()).collect();
    for c in &mut out {
        c.msgs.sort_by_key(|m| m.ts);
    }
    out
}

pub fn compute(export: &Export, clock: &Clock, lo: Ms, hi: Ms) -> Option<MessageStats> {
    let owner = export.owner.as_deref()?;
    let chats = chats(export, owner, lo, hi);
    if chats.is_empty() {
        return None;
    }
    let mine = |m: &Message| m.sender == owner;

    let mut stats: Vec<ChatStat> = chats
        .iter()
        .map(|c| {
            let sent = c.msgs.iter().filter(|m| mine(m)).count() as u32;
            ChatStat {
                name: c.name.clone(),
                is_group: c.is_group,
                total: c.msgs.len() as u32,
                sent,
                received: c.msgs.len() as u32 - sent,
            }
        })
        .collect();
    stats.sort_by(|a, b| b.total.cmp(&a.total).then_with(|| a.name.cmp(&b.name)));
    let sent = stats.iter().map(|s| s.sent).sum();
    let received = stats.iter().map(|s| s.received).sum();
    let most_dmed = stats.iter().find(|s| !s.is_group).cloned();
    let group_mvp = stats.iter().find(|s| s.is_group).map(|s| GroupMvp {
        name: s.name.clone(),
        total: s.total,
        sent: s.sent,
    });

    let all = || {
        chats
            .iter()
            .flat_map(|c| c.msgs.iter().map(move |m| (c, *m)))
    };
    let my_texts = || {
        all()
            .filter(|(_, m)| mine(m) && m.kind == MessageKind::Text)
            .filter_map(|(c, m)| Some((c, m, m.text.as_deref()?)))
    };
    let msg_ref = |(c, m, text): (&Chat, &Message, &str)| MessageRef {
        to: c.name.clone(),
        text: text.to_string(),
        at: clock.format(m.ts).unwrap_or_default(),
    };
    let first_sent = my_texts().min_by_key(|(_, m, _)| m.ts).map(msg_ref);
    let last_sent = my_texts().max_by_key(|(_, m, _)| m.ts).map(msg_ref);

    let mut emoji = Tally::default();
    let mut words = Tally::default();
    let mut distinct: BTreeSet<String> = BTreeSet::new();
    let (mut chars, mut longest, mut laughs) = (0u64, 0u32, 0u32);
    for (_, _, text) in my_texts() {
        emoji.extend(text::emojis(text));
        for w in text::words(text) {
            if !text::is_stopword(&w) {
                words.add(w.clone());
            }
            distinct.insert(w);
        }
        let n = text.chars().count() as u32;
        chars += u64::from(n);
        longest = longest.max(n);
        laughs += u32::from(text::is_laugh(text));
    }

    let mut shares = Shares::default();
    let mut reel_senders = Tally::default();
    let mut media = MediaSent::default();
    let mut reactions_given = Tally::default();
    let mut reactions_received = 0u32;
    for (_, m) in all() {
        let me = mine(m);
        match (m.kind, me) {
            (MessageKind::Share(ShareKind::Reel), true) => shares.reels_sent += 1,
            (MessageKind::Share(ShareKind::Reel), false) => {
                shares.reels_received += 1;
                reel_senders.add(m.sender.clone());
            }
            (MessageKind::Share(ShareKind::Post), true) => shares.posts_sent += 1,
            (MessageKind::Share(ShareKind::Post), false) => shares.posts_received += 1,
            (MessageKind::Share(_), true) => shares.other_sent += 1,
            (MessageKind::Share(_), false) => shares.other_received += 1,
            (MessageKind::Photo, true) => media.photos += 1,
            (MessageKind::Video, true) => media.videos += 1,
            (MessageKind::Audio, true) => media.voice += 1,
            _ => {}
        }
        for r in &m.reactions {
            if r.actor == owner {
                reactions_given.add(r.emoji.trim_end_matches('\u{FE0F}').to_string());
            } else if me {
                reactions_received += 1;
            }
        }
    }
    shares.top_reel_sender = reel_senders.top(1).into_iter().next();
    let any_shares = shares.reels_sent
        + shares.reels_received
        + shares.posts_sent
        + shares.posts_received
        + shares.other_sent
        + shares.other_received;
    let reactions = (reactions_given.total() + reactions_received > 0).then(|| Reactions {
        given: reactions_given.total(),
        received: reactions_received,
        top_given: reactions_given.top(1).into_iter().next(),
    });

    let dms: Vec<&Chat> = chats.iter().filter(|c| !c.is_group).collect();
    Some(MessageStats {
        sent,
        received,
        chats: chats.len() as u32,
        top_chats: stats.iter().take(5).cloned().collect(),
        most_dmed,
        streak: longest_streak(&dms, clock),
        first_sent,
        last_sent,
        shares: (any_shares > 0).then_some(shares),
        top_emoji: emoji.top(10),
        top_words: words.top(10).into_iter().filter(|w| w.count >= 2).collect(),
        distinct_words: distinct.len() as u32,
        characters_typed: chars,
        longest_message_chars: longest,
        laughs,
        double_texts: chats.iter().map(|c| double_texts(c, owner)).sum(),
        reactions,
        media_sent: media,
        night_partner: night_partner(&dms, clock),
        // Minute-precision times would turn most replies into "0 seconds".
        reply_time: (!export.minute_precision)
            .then(|| reply_time(&dms, owner, &stats))
            .flatten(),
        starter: starter(&dms, owner),
        group_mvp,
    })
}

/// Longest run of consecutive local days with at least one message either way.
fn longest_streak(dms: &[&Chat], clock: &Clock) -> Option<Streak> {
    let mut best: Option<(u32, chrono::NaiveDate, chrono::NaiveDate, &str)> = None;
    for c in dms {
        let days: BTreeSet<_> = c.msgs.iter().filter_map(|m| clock.date(m.ts)).collect();
        let mut run: Option<(chrono::NaiveDate, chrono::NaiveDate, u32)> = None;
        for d in days {
            run = match run {
                Some((s, e, n)) if e.succ_opt() == Some(d) => Some((s, d, n + 1)),
                _ => Some((d, d, 1)),
            };
            let (s, e, n) = run.expect("just set");
            // Ties go to the more recent streak.
            if best.is_none_or(|b| n > b.0 || (n == b.0 && e > b.2)) {
                best = Some((n, s, e, c.name.as_str()));
            }
        }
    }
    best.filter(|b| b.0 >= 2).map(|(days, s, e, with)| Streak {
        with: with.to_string(),
        days,
        start: s.to_string(),
        end: e.to_string(),
    })
}

/// Times you messaged again 15 minutes to 24 hours later with no reply in between.
fn double_texts(c: &Chat, owner: &str) -> u32 {
    c.msgs
        .windows(2)
        .filter(|w| {
            let gap = w[1].ts - w[0].ts;
            w[0].sender == owner
                && w[1].sender == owner
                && (DOUBLE_TEXT_GAP..=DOUBLE_TEXT_MAX).contains(&gap)
        })
        .count() as u32
}

fn night_partner(dms: &[&Chat], clock: &Clock) -> Option<NameCount> {
    dms.iter()
        .map(|c| NameCount {
            name: c.name.clone(),
            count: c
                .msgs
                .iter()
                .filter(|m| clock.local(m.ts).is_some_and(|l| l.hour < NIGHT_END_HOUR))
                .count() as u32,
        })
        .filter(|n| n.count > 0)
        .max_by(|a, b| a.count.cmp(&b.count).then_with(|| b.name.cmp(&a.name)))
}

/// Gaps between the other person's message and the next message from
/// the other side, when the next message comes within 12 hours.
fn reply_gaps<'a>(c: &'a Chat, from_owner: bool, owner: &'a str) -> impl Iterator<Item = Ms> + 'a {
    c.msgs.windows(2).filter_map(move |w| {
        let replier_is_owner = w[1].sender == owner;
        let switched = (w[0].sender == owner) != replier_is_owner;
        let gap = w[1].ts - w[0].ts;
        (switched && replier_is_owner == from_owner && gap <= REPLY_WINDOW).then_some(gap)
    })
}

fn reply_time(dms: &[&Chat], owner: &str, ranked: &[ChatStat]) -> Option<ReplyTime> {
    let mine: Vec<Ms> = dms
        .iter()
        .flat_map(|c| reply_gaps(c, true, owner))
        .collect();
    if mine.len() < 5 {
        return None;
    }
    let top: Vec<&str> = ranked
        .iter()
        .filter(|s| !s.is_group)
        .take(5)
        .map(|s| s.name.as_str())
        .collect();
    let fastest_replier = dms
        .iter()
        .filter(|c| top.contains(&c.name.as_str()))
        .filter_map(|c| {
            let gaps: Vec<Ms> = reply_gaps(c, false, owner).collect();
            (gaps.len() >= 5).then(|| Replier {
                name: c.name.clone(),
                median_seconds: (median(gaps) / 1000) as u32,
            })
        })
        .min_by(|a, b| {
            a.median_seconds
                .cmp(&b.median_seconds)
                .then_with(|| a.name.cmp(&b.name))
        });
    Some(ReplyTime {
        replies: mine.len() as u32,
        your_median_seconds: (median(mine) / 1000) as u32,
        fastest_replier,
    })
}

/// A conversation starts with the first message in range or after a 6 hour silence.
fn starter(dms: &[&Chat], owner: &str) -> Option<Starter> {
    let mut by: HashMap<bool, u32> = HashMap::new();
    for c in dms {
        let mut prev: Option<Ms> = None;
        for m in &c.msgs {
            if prev.is_none_or(|p| m.ts - p >= NEW_CONVERSATION_GAP) {
                *by.entry(m.sender == owner).or_default() += 1;
            }
            prev = Some(m.ts);
        }
    }
    let yours = by.get(&true).copied().unwrap_or(0);
    let total = yours + by.get(&false).copied().unwrap_or(0);
    (total >= 5).then_some(Starter {
        conversations: total,
        started_by_you: yours,
    })
}
