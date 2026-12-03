// Draws the shareable summary card on a canvas. Everything happens locally;
// the PNG is produced with canvas.toBlob and never leaves the device unless
// the user shares it.

import { hourLabel, num } from "./format";
import type { Wrapped } from "./types";

export const CARD_W = 1080;
export const CARD_H = 1920;

interface Row {
  label: string;
  value: string;
}

export function cardRows(w: Wrapped, hideNames: boolean): Row[] {
  const m = w.messages;
  const a = w.activity;
  const rows: Row[] = [];
  if (m && m.sent > 0) rows.push({ label: "DMs sent", value: num(m.sent) });
  if (m?.mostDmed)
    rows.push(
      hideNames
        ? { label: "Messages with your #1", value: num(m.mostDmed.total) }
        : { label: "Most DMed", value: m.mostDmed.name },
    );
  if (m?.streak) rows.push({ label: "Longest DM streak", value: `${m.streak.days} days` });
  if (a) rows.push({ label: "Peak hour", value: hourLabel(a.peakHour) });
  if (m && m.topEmoji.length) rows.push({ label: "Top emoji", value: m.topEmoji[0].name });
  if (w.timeSpent) {
    const min = w.timeSpent.totalMinutes;
    rows.push({ label: "Time on app (estimate)", value: min >= 120 ? `~${num(min / 60)} h` : `~${num(min)} min` });
  }
  if (w.content?.likes) rows.push({ label: "Likes given", value: num(w.content.likes) });
  if (a) rows.push({ label: "Night owl score", value: `${Math.round(a.nightOwlPercent)}%` });
  return rows.slice(0, 6);
}

const DISPLAY = '"Anton", "Arial Narrow", Impact, sans-serif';
const MONO = '"Space Mono", ui-monospace, monospace';

function fit(ctx: CanvasRenderingContext2D, text: string, max: number, size: number, family: string): number {
  ctx.font = `${size}px ${family}`;
  const w = ctx.measureText(text).width;
  return w > max ? Math.floor((size * max) / w) : size;
}

function track(ctx: CanvasRenderingContext2D, px: number) {
  // letterSpacing is missing in older Safari; the card still reads fine without it.
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`;
}

export async function drawCard(canvas: HTMLCanvasElement, w: Wrapped, label: string, hideNames: boolean) {
  await Promise.all([document.fonts.load(`200px ${DISPLAY}`), document.fonts.load(`700 30px ${MONO}`)]);
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d")!;
  const pad = 72;
  const inner = CARD_W - pad * 2;
  const ink = "#0a0a0a";

  ctx.fillStyle = "#c6ff00";
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.fillStyle = ink;
  ctx.textBaseline = "alphabetic";

  ctx.font = `700 30px ${MONO}`;
  track(ctx, 3);
  ctx.textAlign = "left";
  ctx.fillText("INSTAWRAPPED", pad, pad + 30);
  ctx.textAlign = "right";
  ctx.fillText("MY INSTAGRAM", CARD_W - pad, pad + 30);
  ctx.textAlign = "left";
  track(ctx, 0);

  const title = label.toUpperCase();
  const titleSize = fit(ctx, title, inner, 380, DISPLAY);
  ctx.font = `${titleSize}px ${DISPLAY}`;
  const titleBase = pad + 70 + titleSize * 0.9;
  ctx.fillText(title, pad - titleSize * 0.03, titleBase);

  const rows = cardRows(w, hideNames);
  const top = titleBase + 70;
  const bottom = CARD_H - 230;
  const rowH = Math.min(220, (bottom - top) / Math.max(1, rows.length));
  rows.forEach((r, i) => {
    const y = top + i * rowH;
    ctx.fillRect(pad, y, inner, 5);
    ctx.font = `700 30px ${MONO}`;
    track(ctx, 2);
    ctx.fillText(r.label.toUpperCase(), pad, y + 52);
    track(ctx, 0);
    const size = fit(ctx, r.value.toUpperCase(), inner, Math.min(130, rowH - 80), DISPLAY);
    ctx.font = `${size}px ${DISPLAY}`;
    ctx.fillText(r.value.toUpperCase(), pad, y + 64 + size * 0.92);
  });

  ctx.fillRect(pad, CARD_H - 200, inner, 5);
  ctx.font = `400 26px ${MONO}`;
  ctx.fillText("Made on my own device from my Instagram data export.", pad, CARD_H - 140);
  if (w.timeSpent) ctx.fillText("Time on app is estimated from activity timestamps.", pad, CARD_H - 100);
}

export function cardBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not create the image"))), "image/png"),
  );
}
