// SVG path data for the collage shapes, all in a 100x100 box.

export type ShapeKind = "burst" | "flower" | "blob" | "circle" | "ring" | "squiggle" | "zigzag" | "half" | "pill" | "arch";

function polar(cx: number, cy: number, r: number, a: number): string {
  return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
}

/** Sticker starburst: alternating outer and inner points. */
function burst(points: number, inner: number): string {
  const out: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    out.push(polar(50, 50, i % 2 ? inner : 50, (Math.PI * i) / points - Math.PI / 2));
  }
  return `M${out.join("L")}Z`;
}

/** Scalloped circle: a ring of arcs. */
function flower(petals: number): string {
  const r = 50 - 50 * Math.sin(Math.PI / petals) * 0.9;
  const pr = 50 - r;
  let d = "";
  for (let i = 0; i < petals; i++) {
    const a0 = (2 * Math.PI * i) / petals;
    const a1 = (2 * Math.PI * (i + 1)) / petals;
    const p0 = polar(50, 50, r, a0);
    const p1 = polar(50, 50, r, a1);
    d += `${i === 0 ? `M${p0}` : ""}A${pr.toFixed(2)},${pr.toFixed(2)} 0 0 1 ${p1}`;
  }
  return `${d}Z`;
}

export const PATHS: Record<ShapeKind, { d: string; stroke?: boolean }> = {
  burst: { d: burst(14, 38) },
  flower: { d: flower(10) },
  blob: { d: "M50 4C70 3 92 16 95 38C99 60 86 72 76 84C64 98 40 99 25 89C9 78 2 60 6 42C10 22 30 5 50 4Z" },
  circle: { d: "M50 2A48 48 0 1 1 49.99 2Z" },
  ring: { d: "M50 8A42 42 0 1 1 49.99 8Z", stroke: true },
  squiggle: { d: "M4 50C14 26 24 26 34 50S54 74 64 50S84 26 96 50", stroke: true },
  zigzag: { d: "M4 64L20 36L36 64L52 36L68 64L84 36L96 58", stroke: true },
  half: { d: "M2 98A48 48 0 0 1 98 98Z" },
  pill: { d: "M30 20H70A30 30 0 0 1 70 80H30A30 30 0 0 1 30 20Z" },
  arch: { d: "M10 100V50A40 40 0 0 1 90 50V100H66V50A16 16 0 0 0 34 50V100Z" },
};
