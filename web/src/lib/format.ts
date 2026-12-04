// Formatters are built once: constructing Intl objects is the slow part,
// and slides call these per bar and per heatmap cell while mounting.

const nf = new Intl.NumberFormat();
const hourFmt = new Intl.DateTimeFormat([], { hour: "numeric" });
const dayFmt = new Intl.DateTimeFormat([], { day: "numeric", month: "short" });
const dayYearFmt = new Intl.DateTimeFormat([], { day: "numeric", month: "short", year: "numeric" });
const dayTimeFmt = new Intl.DateTimeFormat([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const monthNarrowFmt = new Intl.DateTimeFormat([], { month: "narrow" });
const monthLongFmt = new Intl.DateTimeFormat([], { month: "long" });
const weekdayFmt = new Intl.DateTimeFormat([], { weekday: "short" });

export const num = (n: number) => nf.format(Math.round(n));

const hourLabels = Array.from({ length: 24 }, (_, h) => hourFmt.format(new Date(2000, 0, 1, h)));
const twelveHour = /[ap]\.?\s?m/i.test(hourLabels[13]);

export const hourLabel = (h: number): string => hourLabels[h];

/** Short hour for chart axes: "12a", "6p" or "00", "18" depending on the locale clock. */
export function hourTick(h: number): string {
  return twelveHour ? hourLabels[h].replace(/[\s.]/g, "").slice(0, -1).toLowerCase() : String(h).padStart(2, "0");
}

function parseDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function dateLabel(iso: string, withYear = false): string {
  return (withYear ? dayYearFmt : dayFmt).format(parseDate(iso));
}

export function dateTimeLabel(isoMinute: string): string {
  const [date, time] = isoMinute.split("T");
  const [h, min] = time.split(":").map(Number);
  const d = parseDate(date);
  d.setHours(h, min);
  return dayTimeFmt.format(d);
}

export const monthTick = (key: string): string => monthNarrowFmt.format(parseDate(`${key}-01`));
export const monthName = (key: string): string => monthLongFmt.format(parseDate(`${key}-01`));

// 2024-01-01 was a Monday; core counts weekdays from Monday.
const weekdays = Array.from({ length: 7 }, (_, i) => weekdayFmt.format(new Date(2024, 0, 1 + i)));
export const weekdayNames = (): string[] => weekdays;

/**
 * Core counts emoji without U+FE0F so "❤" and "❤️" add up. Symbols like ❤ and
 * ☀ default to plain text style, so the selector goes back on for display.
 */
export function emojiGlyph(e: string): string {
  const cps = [...e];
  const cp = cps.length === 1 ? cps[0].codePointAt(0)! : 0;
  const textDefault = (cp >= 0x2190 && cp <= 0x2bff) || cp === 0x00a9 || cp === 0x00ae;
  return textDefault ? `${e}\ufe0f` : e;
}

const NBSP = "\u00a0";

export function minutesLabel(min: number): string {
  if (min < 60) return `${Math.round(min)}${NBSP}min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}${NBSP}h ${m}${NBSP}min` : `${h}${NBSP}h`;
}

export function secondsLabel(s: number): string {
  if (s < 60) return `${s}${NBSP}sec`;
  return minutesLabel(s / 60);
}

export function rangeLabel(start: string, end: string): string {
  const s = parseDate(start);
  const e = parseDate(end);
  const wholeYear =
    s.getFullYear() === e.getFullYear() &&
    s.getMonth() === 0 &&
    s.getDate() === 1 &&
    e.getMonth() === 11 &&
    e.getDate() === 31;
  if (wholeYear) return String(s.getFullYear());
  return `${dateLabel(start, true)} – ${dateLabel(end, true)}`;
}
