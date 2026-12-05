// Draws the shareable summary card on a canvas. Everything happens locally;
// the PNG comes from canvas.toBlob and leaves the device only if the user
// saves or shares it.

import { emojiGlyph, hourLabel, num } from "./format";
import { PATHS, type ShapeKind } from "./shapes";
import { personality } from "./slides";
import type { Wrapped } from "./types";

export const CARD_W = 1080;
export const CARD_H = 1920;

export interface Variant {
  id: string;
  name: string;
  bg: string;
  fg: string;
  pop: string;
  onPop: string;
  pop2: string;
  onPop2: string;
}

const INK = "#121212";
const CREAM = "#fff4e0";

export const VARIANTS: Variant[] = [
  { id: "pink", name: "Pink", bg: "#ff4fa3", fg: INK, pop: "#c8ff3d", onPop: INK, pop2: "#3d2bff", onPop2: CREAM },
  { id: "lime", name: "Lime", bg: "#c8ff3d", fg: INK, pop: "#7a2bff", onPop: CREAM, pop2: "#ff4fa3", onPop2: INK },
  { id: "blue", name: "Blue", bg: "#3d2bff", fg: CREAM, pop: "#ff8a1f", onPop: INK, pop2: "#ff9fd6", onPop2: INK },
  { id: "night", name: "Night", bg: INK, fg: CREAM, pop: "#c8ff3d", onPop: INK, pop2: "#ff4fa3", onPop2: INK },
];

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
        ? { label: "Messages with my #1", value: num(m.mostDmed.total) }
        : { label: "Most DMed", value: m.mostDmed.name },
    );
  const type = personality(w);
  if (type) rows.push({ label: "Texting personality", value: type.name.replace(/^The /, "") });
  if (m?.streak) rows.push({ label: "Longest streak", value: `${m.streak.days} days` });
  if (a) rows.push({ label: "Peak hour", value: hourLabel(a.peakHour) });
  if (m && m.topEmoji.length) rows.push({ label: "Top emoji", value: emojiGlyph(m.topEmoji[0].name) });
  if (w.timeSpent) {
    const min = w.timeSpent.totalMinutes;
    rows.push({ label: "Time on app (estimate)", value: min >= 120 ? `~${num(min / 60)} h` : `~${num(min)} min` });
  }
  if (w.content?.likes) rows.push({ label: "Likes given", value: num(w.content.likes) });
  return rows.slice(0, 6);
}

const DISPLAY = '"Bricolage Grotesque Variable", "Arial Narrow", sans-serif';
const MONO = '"Space Mono", ui-monospace, monospace';

type Ctx = CanvasRenderingContext2D & { fontStretch?: string; letterSpacing?: string };

function setFont(ctx: Ctx, weight: number, size: number, family: string, stretch: "condensed" | "normal" = "normal") {
  ctx.font = `${weight} ${stretch === "condensed" ? "condensed " : ""}${size}px ${family}`;
  if ("fontStretch" in ctx) ctx.fontStretch = stretch;
}

/** Largest size up to `size` at which `text` fits in `max` px. */
function fit(ctx: Ctx, text: string, max: number, size: number, weight: number, family: string, stretch: "condensed" | "normal") {
  setFont(ctx, weight, size, family, stretch);
  const w = ctx.measureText(text).width;
  return w > max ? Math.floor((size * max) / w) : size;
}

function shape(ctx: Ctx, kind: ShapeKind, x: number, y: number, size: number, color: string, rotate = 0) {
  const p = PATHS[kind];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.scale(size / 100, size / 100);
  ctx.translate(-50, -50);
  const path = new Path2D(p.d);
  if (p.stroke) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(path);
  } else {
    ctx.fillStyle = color;
    ctx.fill(path);
  }
  ctx.restore();
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Text on a strip, the slides' "tape". */
function tape(ctx: Ctx, text: string, x: number, y: number, size: number, bg: string, fg: string) {
  setFont(ctx, 700, size, MONO);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "2px";
  const w = ctx.measureText(text).width;
  const padX = size * 0.5;
  const h = size * 1.7;
  ctx.fillStyle = bg;
  ctx.fillRect(x, y - h * 0.72, w + padX * 2, h);
  ctx.fillStyle = fg;
  ctx.fillText(text, x + padX, y);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
}

export async function drawCard(
  canvas: HTMLCanvasElement,
  w: Wrapped,
  label: string,
  hideNames: boolean,
  v: Variant = VARIANTS[0],
  photo: string | null = null,
) {
  await Promise.all([
    document.fonts.load(`800 200px ${DISPLAY}`),
    document.fonts.load(`700 30px ${MONO}`),
  ]);
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d") as Ctx;
  const pad = 80;
  const inner = CARD_W - pad * 2;

  ctx.fillStyle = v.bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Collage layer, kept to the edges so text never depends on it.
  shape(ctx, "flower", 960, 250, 620, v.pop, 12);
  shape(ctx, "blob", 60, 1780, 520, v.pop2, -20);
  shape(ctx, "ring", 1000, 1560, 200, v.fg, 0);
  shape(ctx, "squiggle", 900, 1820, 300, v.fg, -12);

  ctx.textBaseline = "alphabetic";
  tape(ctx, "INSTAWRAPPED", pad, pad + 40, 32, v.fg, v.bg);

  let y = pad + 200;
  if (w.owner && !hideNames) {
    const size = fit(ctx, `${w.owner}'s`, inner * 0.8, 110, 800, DISPLAY, "normal");
    setFont(ctx, 800, size, DISPLAY, "normal");
    ctx.fillStyle = v.fg;
    ctx.fillText(`${w.owner}'s`, pad, y);
    y += 40;
  }
  // Your profile photo as a sticker top right, clear of the name (which is
  // fitted to 80% width) and above the year. Hidden with names, since a face
  // identifies you just as well.
  if (photo && !hideNames) await avatar(ctx, photo, CARD_W - pad - 95, pad + 115, 95, v);

  // Year with outlined echoes stacked above it, like the slides.
  const title = label.toUpperCase();
  const tsize = fit(ctx, title, inner, 340, 800, DISPLAY, "condensed");
  setFont(ctx, 800, tsize, DISPLAY, "condensed");
  // Room for the two echoes above the solid line, so they clear the name.
  const step = tsize * 0.14;
  const base = y + 20 + tsize * 0.74 + 2 * step;
  ctx.lineWidth = 5;
  ctx.strokeStyle = v.fg;
  for (let k = 2; k >= 1; k--) ctx.strokeText(title, pad, base - k * step);
  ctx.fillStyle = v.fg;
  ctx.fillText(title, pad, base);
  tape(ctx, "ON INSTAGRAM", pad, base + 70, 34, v.pop, v.onPop);

  // Stat tiles: two columns of slightly tilted cards, each with its own text colour.
  const rows = cardRows(w, hideNames);
  const tiles = [
    { bg: v.fg, fg: v.bg },
    { bg: v.pop2, fg: v.onPop2 },
    { bg: CREAM === v.bg ? INK : CREAM, fg: CREAM === v.bg ? CREAM : INK },
    { bg: v.pop, fg: v.onPop },
  ];
  const top = base + 140;
  const gap = 28;
  const tileW = (inner - gap) / 2;
  const tileH = Math.min(250, (CARD_H - 300 - top - gap * 2) / 3);
  rows.forEach((r, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = pad + col * (tileW + gap);
    const ty = top + row * (tileH + gap);
    const t = tiles[(i + row) % tiles.length];
    ctx.save();
    ctx.translate(x + tileW / 2, ty + tileH / 2);
    ctx.rotate(((i % 2 ? 1.5 : -1.5) * Math.PI) / 180);
    ctx.translate(-tileW / 2, -tileH / 2);
    roundRect(ctx, 0, 0, tileW, tileH, 34);
    ctx.fillStyle = t.bg;
    ctx.fill();
    ctx.fillStyle = t.fg;
    setFont(ctx, 700, 26, MONO);
    ctx.fillText(r.label.toUpperCase(), 32, 58);
    const vs = fit(ctx, r.value.toUpperCase(), tileW - 64, Math.min(120, tileH - 90), 800, DISPLAY, "condensed");
    setFont(ctx, 800, vs, DISPLAY, "condensed");
    ctx.fillText(r.value.toUpperCase(), 32, tileH - 36);
    ctx.restore();
  });

  setFont(ctx, 400, 26, MONO);
  ctx.fillStyle = v.fg;
  const foot = CARD_H - 150;
  tape(ctx, "Made on my own device from my Instagram export.", pad, foot, 24, v.fg, v.bg);
  if (w.timeSpent) tape(ctx, "Time on app is estimated from activity timestamps.", pad, foot + 52, 24, v.fg, v.bg);
}

/** A circular photo with a ring in the variant's pop colour. */
async function avatar(ctx: Ctx, url: string, cx: number, cy: number, r: number, v: Variant) {
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    return;
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-6 * Math.PI) / 180);
  ctx.fillStyle = v.pop2;
  ctx.beginPath();
  ctx.arc(14, 14, r + 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = v.pop;
  ctx.beginPath();
  ctx.arc(0, 0, r + 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  // Cover: scale the shorter side to the circle, centre the rest.
  const s = (2 * r) / Math.min(img.naturalWidth, img.naturalHeight);
  const w = img.naturalWidth * s;
  const h = img.naturalHeight * s;
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

export function cardBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not create the image"))), "image/png"),
  );
}
