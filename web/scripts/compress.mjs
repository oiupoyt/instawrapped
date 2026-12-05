// Writes brotli (.br) and gzip (.gz) copies of compressible files in dist/,
// so the server can send them without compressing anything at request time.
// A copy is kept only when it saves at least 10%. Uses Node's built-in zlib.
//   node scripts/compress.mjs [dir]

import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const dir = resolve(process.argv[2] ?? "dist");
// index.html is filled in per request (link-preview URL), so it is skipped.
const SKIP = /(\.(br|gz|png|jpe?g|webp|gif|woff2?)$)|(^|\/)index\.html$/i;

function walk(d) {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

let before = 0;
let afterBr = 0;
let afterGz = 0;
let count = 0;
for (const file of walk(dir)) {
  if (/\.(br|gz)$/.test(file)) unlinkSync(file); // stale output from an earlier build
}
for (const file of walk(dir)) {
  if (SKIP.test(file.slice(dir.length + 1))) continue;
  const raw = readFileSync(file);
  const br = brotliCompressSync(raw, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
    },
  });
  const gz = gzipSync(raw, { level: 9 });
  const worth = (c) => c.length <= raw.length * 0.9;
  if (worth(br)) writeFileSync(`${file}.br`, br);
  if (worth(gz)) writeFileSync(`${file}.gz`, gz);
  before += raw.length;
  afterBr += worth(br) ? br.length : raw.length;
  afterGz += worth(gz) ? gz.length : raw.length;
  count++;
}
const kb = (n) => `${Math.round(n / 1024)} KB`;
console.log(`compressed ${count} files: ${kb(before)} -> br ${kb(afterBr)}, gzip ${kb(afterGz)}`);
