// Renders the story's music to a WAV file, to listen to or check it without
// the browser. Sections are assembled the way the page plays them: back to
// back, each one's tail overlapping the start of the next.
//   node --experimental-strip-types scripts/render-music.mjs [out.wav] [rate]
// (Node 22.6+; the flag is not needed from Node 23.6.)
// Prints render time and level per section, and the song's peak.

import { writeFileSync } from "node:fs";
import { SECTIONS, SECTION_STARTS, SONG_SECONDS, TAIL, renderSection } from "../src/lib/synth.ts";

const out = process.argv[2] ?? "music.wav";
const rate = Number(process.argv[3] ?? 44100);

const length = Math.round(SONG_SECONDS * rate);
const left = new Float32Array(length);
const right = new Float32Array(length);
const db = (x) => (20 * Math.log10(Math.max(x, 1e-9))).toFixed(1);

let slowest = 0;
SECTIONS.forEach((s, i) => {
  const t = performance.now();
  const r = renderSection(i, rate);
  const ms = performance.now() - t;
  slowest = Math.max(slowest, ms);
  const start = Math.round(SECTION_STARTS[i] * rate);
  let sum = 0;
  for (let j = 0; j < r.left.length; j++) {
    // The last section's tail wraps onto the start, as when the song loops.
    const k = (start + j) % length;
    left[k] += r.left[j];
    right[k] += r.right[j];
    if (j < r.length) sum += r.left[j] * r.left[j];
  }
  const secs = (r.length / rate).toFixed(1).padStart(5);
  console.log(`${s.name.padEnd(13)} ${secs} s  rendered in ${Math.round(ms).toString().padStart(4)} ms  RMS ${db(Math.sqrt(sum / r.length))} dBFS`);
});

let peak = 0;
for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
console.log(`song ${SONG_SECONDS.toFixed(1)} s (tail ${TAIL} s per section), peak ${db(peak)} dBFS, slowest section ${Math.round(slowest)} ms`);

const pcm = Buffer.alloc(length * 4);
for (let i = 0; i < length; i++) {
  pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, left[i])) * 32767), i * 4);
  pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, right[i])) * 32767), i * 4 + 2);
}
const h = Buffer.alloc(44);
h.write("RIFF", 0);
h.writeUInt32LE(36 + pcm.length, 4);
h.write("WAVE", 8);
h.write("fmt ", 12);
h.writeUInt32LE(16, 16);
h.writeUInt16LE(1, 20);
h.writeUInt16LE(2, 22);
h.writeUInt32LE(rate, 24);
h.writeUInt32LE(rate * 4, 28);
h.writeUInt16LE(4, 32);
h.writeUInt16LE(16, 34);
h.write("data", 36);
h.writeUInt32LE(pcm.length, 40);
writeFileSync(out, Buffer.concat([h, pcm]));
console.log(`wrote ${out}`);
