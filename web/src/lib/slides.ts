// Picks the slides a given Wrapped can support. A slide whose data is
// missing or too thin is left out rather than shown with zeros.

import { secondsLabel } from "./format";
import type { ChatStat, Content, Follows, MessageRef, NameCount, TimeSpent, Wrapped } from "./types";

export type Theme = "pink" | "blue" | "lime" | "orange" | "violet" | "night" | "cream" | "sky";

export interface Habit {
  value: number;
  format: "num" | "percent" | "seconds";
  label: string;
}

export interface Personality {
  name: string;
  /** The stat that earned it, shown on the slide. */
  why: string;
}

export type SlideData =
  | { kind: "open"; owner: string | null; label: string; days: number }
  | { kind: "messages"; sent: number; received: number; chats: number }
  | { kind: "top-chat"; top: ChatStat }
  | { kind: "top-five"; list: ChatStat[] }
  | { kind: "streak"; with: string; days: number; start: string; end: string }
  | { kind: "first-last"; first: MessageRef; last: MessageRef | null }
  | { kind: "reels"; received: number; sent: number; top: NameCount | null }
  | { kind: "peak-hour"; hourly: number[]; peak: number }
  | { kind: "heatmap"; heatmap: number[][] }
  | { kind: "night"; percent: number; partner: NameCount | null }
  | { kind: "busiest-day"; day: NameCount; month: NameCount }
  | { kind: "emoji"; list: NameCount[] }
  | { kind: "words"; list: NameCount[]; distinct: number }
  | { kind: "personality"; type: Personality | null; habits: Habit[] }
  | { kind: "content"; content: Content }
  | { kind: "liked"; list: NameCount[] }
  | { kind: "follows"; follows: Follows }
  | { kind: "time"; time: TimeSpent }
  | { kind: "summary" }
  | { kind: "invite" };

export interface Slide {
  key: string;
  theme: Theme;
  /** Auto-advance after this many ms; 0 means stay. */
  duration: number;
  /** A line shown before the reveal, Wrapped style. */
  tease: string | null;
  data: SlideData;
}

/** Characters per printed novel page, used for the "pages typed" habit. */
export const CHARS_PER_PAGE = 1800;

const THEMES: Record<SlideData["kind"], Theme> = {
  open: "night",
  messages: "pink",
  "top-chat": "blue",
  "top-five": "lime",
  streak: "orange",
  "first-last": "cream",
  reels: "violet",
  "peak-hour": "sky",
  heatmap: "night",
  night: "violet",
  "busiest-day": "orange",
  emoji: "pink",
  words: "lime",
  personality: "blue",
  content: "cream",
  liked: "sky",
  follows: "orange",
  time: "lime",
  summary: "night",
  invite: "pink",
};
const FALLBACK: Theme[] = ["pink", "sky", "orange", "lime", "blue", "cream", "violet"];

const TEASES: Partial<Record<SlideData["kind"], string>> = {
  "top-chat": "One person got more of your messages than anyone else. Any guesses?",
  emoji: "One emoji did a lot of talking for you.",
  time: "Your export has no screen time. So we worked it out from what you did.",
};

/**
 * A texting personality, only when a stat clears a stated bar. Each
 * candidate scores how far past its bar it is; the biggest margin wins.
 */
export function personality(w: Wrapped): Personality | null {
  const m = w.messages;
  const a = w.activity;
  const pct = (n: number) => `${Math.round(n)}%`;
  const options: { name: string; score: number; why: string }[] = [];
  if (a && a.nightOwlPercent >= 15)
    options.push({
      name: "The Night Owl",
      score: a.nightOwlPercent / 15,
      why: `${pct(a.nightOwlPercent)} of what you did happened between midnight and 5 AM.`,
    });
  if (m && m.sent >= 100 && m.doubleTexts / m.sent >= 0.06)
    options.push({
      name: "The Double Texter",
      score: m.doubleTexts / m.sent / 0.06,
      why: `You double texted ${m.doubleTexts} times: messaging again before anyone replied.`,
    });
  if (m?.starter && m.starter.conversations >= 20 && m.starter.startedByYou / m.starter.conversations >= 0.6)
    options.push({
      name: "The Conversation Starter",
      score: m.starter.startedByYou / m.starter.conversations / 0.6,
      why: `You started ${pct((m.starter.startedByYou * 100) / m.starter.conversations)} of your conversations.`,
    });
  if (m?.shares && m.shares.reelsSent >= 50 && m.shares.reelsSent >= m.shares.reelsReceived)
    options.push({
      name: "The Reel Dealer",
      score: m.shares.reelsSent / Math.max(50, m.shares.reelsReceived),
      why: `You sent ${m.shares.reelsSent} reels, more than you got back.`,
    });
  if (m?.replyTime && m.replyTime.replies >= 30 && m.replyTime.yourMedianSeconds <= 120)
    options.push({
      name: "The Speed Replier",
      score: 120 / Math.max(10, m.replyTime.yourMedianSeconds),
      why: `Your typical reply landed in ${secondsLabel(m.replyTime.yourMedianSeconds)}.`,
    });
  options.sort((x, y) => y.score - x.score);
  return options[0] ? { name: options[0].name, why: options[0].why } : null;
}

export function buildSlides(w: Wrapped, label: string): SlideData[] {
  const out: SlideData[] = [{ kind: "open", owner: w.owner, label, days: w.range.days }];
  const m = w.messages;
  const a = w.activity;

  if (m && m.sent + m.received > 0) {
    out.push({ kind: "messages", sent: m.sent, received: m.received, chats: m.chats });
    if (m.mostDmed) out.push({ kind: "top-chat", top: m.mostDmed });
    if (m.topChats.length >= 3) out.push({ kind: "top-five", list: m.topChats });
    if (m.streak) out.push({ kind: "streak", ...m.streak });
    if (m.firstSent) out.push({ kind: "first-last", first: m.firstSent, last: m.lastSent });
    if (m.shares && m.shares.reelsReceived + m.shares.reelsSent > 0)
      out.push({ kind: "reels", received: m.shares.reelsReceived, sent: m.shares.reelsSent, top: m.shares.topReelSender });
  }
  if (a) {
    out.push({ kind: "peak-hour", hourly: a.hourly, peak: a.peakHour });
    if (a.actions >= 50) out.push({ kind: "heatmap", heatmap: a.heatmap });
    out.push({ kind: "night", percent: a.nightOwlPercent, partner: m?.nightPartner ?? null });
    out.push({ kind: "busiest-day", day: a.busiestDay, month: a.busiestMonth });
  }
  if (m) {
    if (m.topEmoji.length > 0) out.push({ kind: "emoji", list: m.topEmoji.slice(0, 5) });
    if (m.topWords.length >= 3) out.push({ kind: "words", list: m.topWords.slice(0, 6), distinct: m.distinctWords });
    const habits: Habit[] = [];
    if (m.laughs > 0) habits.push({ value: m.laughs, format: "num", label: "messages where you laughed" });
    if (m.doubleTexts > 0) habits.push({ value: m.doubleTexts, format: "num", label: "double texts" });
    if (m.replyTime)
      habits.push({ value: m.replyTime.yourMedianSeconds, format: "seconds", label: "your typical reply time" });
    if (m.starter)
      habits.push({
        value: Math.round((m.starter.startedByYou * 100) / m.starter.conversations),
        format: "percent",
        label: "of conversations you started",
      });
    if (m.charactersTyped >= CHARS_PER_PAGE)
      habits.push({ value: Math.round(m.charactersTyped / CHARS_PER_PAGE), format: "num", label: "novel pages of typing" });
    const type = personality(w);
    if (type || habits.length >= 2) out.push({ kind: "personality", type, habits: habits.slice(0, 4) });
  }
  const c = w.content;
  if (c && ((c.likes ?? 0) > 0 || (c.comments ?? 0) > 0 || (c.saves ?? 0) > 0)) {
    out.push({ kind: "content", content: c });
    if (c.topLikedAccounts.length >= 3) out.push({ kind: "liked", list: c.topLikedAccounts });
  }
  const f = w.follows;
  if (f && (f.followed ?? 0) + (f.followersGained ?? 0) > 0) out.push({ kind: "follows", follows: f });
  if (w.timeSpent) out.push({ kind: "time", time: w.timeSpent });
  out.push({ kind: "summary" }, { kind: "invite" });
  return out;
}

const TEASE_MS = 1600;

export function toSlides(data: SlideData[]): Slide[] {
  let prev: Theme | null = null;
  return data.map((d, i) => {
    let theme = THEMES[d.kind];
    if (theme === prev) theme = FALLBACK.find((t) => t !== prev && t !== THEMES[data[i + 1]?.kind]) ?? theme;
    prev = theme;
    const tease = TEASES[d.kind] ?? null;
    // The card and invite slides have buttons, so they wait for the user.
    const still = d.kind === "summary" || d.kind === "invite";
    const base = still ? 0 : ["heatmap", "first-last", "time", "personality", "top-five"].includes(d.kind) ? 9000 : 7000;
    return { key: d.kind, theme, duration: base && (tease ? base + TEASE_MS : base), tease, data: d };
  });
}

export const teaseMs = TEASE_MS;

export function hasStory(data: SlideData[]): boolean {
  return data.some((d) => d.kind !== "open" && d.kind !== "summary" && d.kind !== "invite");
}
