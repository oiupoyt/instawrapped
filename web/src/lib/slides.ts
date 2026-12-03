// Picks the slides a given Wrapped can support. A slide whose data is
// missing or too thin is left out rather than shown with zeros.

import type { ChatStat, Content, Follows, MessageRef, NameCount, TimeSpent, Wrapped } from "./types";

export type Theme = "lime" | "orange" | "blue" | "pink" | "black";

export interface Habit {
  value: number;
  format: "num" | "percent" | "seconds";
  label: string;
}

export type SlideData =
  | { kind: "open"; label: string; days: number }
  | { kind: "messages"; sent: number; received: number; chats: number }
  | { kind: "top-chat"; top: ChatStat; list: ChatStat[] }
  | { kind: "streak"; with: string; days: number; start: string; end: string }
  | { kind: "first-last"; first: MessageRef; last: MessageRef | null }
  | { kind: "reels"; received: number; sent: number; top: NameCount | null; posts: number }
  | { kind: "peak-hour"; hourly: number[]; peak: number }
  | { kind: "heatmap"; heatmap: number[][] }
  | { kind: "night"; percent: number; partner: NameCount | null }
  | { kind: "busiest-day"; day: NameCount; month: NameCount }
  | { kind: "emoji"; list: NameCount[] }
  | { kind: "words"; list: NameCount[]; distinct: number }
  | { kind: "habits"; items: Habit[] }
  | { kind: "content"; content: Content }
  | { kind: "liked"; list: NameCount[] }
  | { kind: "follows"; follows: Follows }
  | { kind: "time"; time: TimeSpent }
  | { kind: "summary" };

export interface Slide {
  key: string;
  theme: Theme;
  /** Auto-advance after this many ms; 0 means stay. */
  duration: number;
  data: SlideData;
}

const CYCLE: Theme[] = ["lime", "orange", "blue", "pink", "black"];
/** Characters per printed novel page, used for the "pages typed" habit. */
export const CHARS_PER_PAGE = 1800;

export function buildSlides(w: Wrapped, label: string): SlideData[] {
  const out: SlideData[] = [{ kind: "open", label, days: w.range.days }];
  const m = w.messages;
  const a = w.activity;

  if (m && m.sent + m.received > 0) {
    out.push({ kind: "messages", sent: m.sent, received: m.received, chats: m.chats });
    if (m.mostDmed) out.push({ kind: "top-chat", top: m.mostDmed, list: m.topChats });
    if (m.streak) out.push({ kind: "streak", ...m.streak });
    if (m.firstSent) out.push({ kind: "first-last", first: m.firstSent, last: m.lastSent });
    if (m.shares && m.shares.reelsReceived + m.shares.reelsSent > 0)
      out.push({
        kind: "reels",
        received: m.shares.reelsReceived,
        sent: m.shares.reelsSent,
        top: m.shares.topReelSender,
        posts: m.shares.postsReceived + m.shares.postsSent,
      });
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
      habits.push({
        value: Math.round(m.charactersTyped / CHARS_PER_PAGE),
        format: "num",
        label: "novel pages of typing",
      });
    if (habits.length >= 2) out.push({ kind: "habits", items: habits.slice(0, 4) });
  }
  const c = w.content;
  if (c && ((c.likes ?? 0) > 0 || (c.comments ?? 0) > 0 || (c.saves ?? 0) > 0)) {
    out.push({ kind: "content", content: c });
    if (c.topLikedAccounts.length >= 3) out.push({ kind: "liked", list: c.topLikedAccounts });
  }
  const f = w.follows;
  if (f && (f.followed ?? 0) + (f.followersGained ?? 0) > 0) out.push({ kind: "follows", follows: f });
  if (w.timeSpent) out.push({ kind: "time", time: w.timeSpent });
  out.push({ kind: "summary" });
  return out;
}

export function toSlides(data: SlideData[]): Slide[] {
  let c = 0;
  return data.map((d) => {
    const theme: Theme = d.kind === "open" || d.kind === "summary" ? "black" : CYCLE[c++ % CYCLE.length];
    const duration =
      d.kind === "summary" ? 0 : d.kind === "heatmap" || d.kind === "first-last" || d.kind === "time" ? 9000 : 6500;
    return { key: d.kind, theme, duration, data: d };
  });
}

export function hasStory(data: SlideData[]): boolean {
  return data.some((d) => d.kind !== "open" && d.kind !== "summary");
}
