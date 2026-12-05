// Renders the story's music loop to a WAV file, to listen to or check it
// without the browser:
//   node --experimental-strip-types scripts/render-music.mjs [out.wav] [rate]
// (Node 22.6+; the flag is not needed from Node 23.6.)

import { writeFileSync } from "node:fs";
import { renderLoop } from "../src/lib/synth.ts";

const out = process.argv[2] ?? "music-loop.wav";
const rate = Number(process.argv[3] ?? 44100);

const t = performance.now();
const { left, right, length } = renderLoop(rate);
const ms = Math.round(performance.now() - t);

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
console.log(`rendered ${(length / rate).toFixed(2)} s in ${ms} ms -> ${out}`);
