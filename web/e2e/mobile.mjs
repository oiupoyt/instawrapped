// Mobile end-to-end run against a running server:
//   node e2e/mobile.mjs [url] [zip] [outDir]
// Emulates a 390x844 touch phone with 4x CPU throttling (a mid-range phone),
// loads the zip, screenshots every slide, measures frame times during slide
// wipes, then repeats with prefers-reduced-motion. Fails on any request to
// another origin or any console error.

import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const url = process.argv[2] ?? "http://127.0.0.1:8099/";
const zip = resolve(process.argv[3] ?? "../exports/demo-export.zip");
const out = resolve(process.argv[4] ?? "../exports/shots");
mkdirSync(out, { recursive: true });

const origin = new URL(url).origin;
const problems = [];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium" });

async function run(reducedMotion) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: reducedMotion ? "reduce" : "no-preference",
  });
  const page = await ctx.newPage();
  page.on("request", (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith("blob:") && !u.startsWith("data:")) problems.push(`external request: ${u}`);
  });
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  await page.goto(url);
  const tag = reducedMotion ? "rm" : "m";
  // Let entrance animations finish so the capture shows the settled layout.
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${tag}-00-landing.png`, fullPage: true });
  await page.setInputFiles('input[type=file][accept]', zip);
  await page.waitForSelector(".play", { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${tag}-00-picker.png` });
  await page.click(".play");
  await page.waitForSelector(".frame");
  // Pause auto-advance; navigation still works while paused.
  await page.keyboard.press("Space");

  const total = Number((await page.getAttribute(".frame", "aria-label")).match(/of (\d+)/)[1]);
  const frameStats = [];
  let sawCard = false;
  for (let i = 0; i < total; i++) {
    await page.waitForTimeout(reducedMotion ? 300 : 2200);
    const kind = await page.evaluate(() => document.querySelector(".slot .label")?.textContent.trim() ?? "?");
    await page.screenshot({ path: `${out}/${tag}-${String(i + 1).padStart(2, "0")}.png` });
    // The summary card renders a PNG locally.
    if (await page.$("canvas.card")) {
      const png = await page.$eval("canvas.card", (c) => c.toDataURL("image/png").length);
      if (png < 10000) problems.push("summary card looks empty");
      sawCard = true;
    }
    if (i === total - 1) break;
    // Record frame intervals across the wipe into the next slide.
    await page.evaluate(() => {
      window.__frames = [];
      let last = performance.now();
      const tick = (now) => {
        window.__frames.push(now - last);
        last = now;
        if (window.__frames.length < 45) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    // Tap the right side of the screen, like a thumb would.
    await page.touchscreen.tap(330, 420);
    await page.waitForTimeout(800);
    const frames = await page.evaluate(() => window.__frames.slice(1));
    // Elapsed time at which each slow frame ended, to tell a late start from mid-wipe stutter.
    let t = 0;
    const slowAt = frames.flatMap((f) => ((t += f), f > 20 ? [Math.round(t)] : []));
    frameStats.push({ slide: i + 1, kind, worst: Math.max(...frames), over20: slowAt.length, slowAt });
  }
  if (!sawCard) problems.push("never reached the summary card");
  await ctx.close();
  return frameStats;
}

const motion = await run(false);
await run(true);
await browser.close();

console.log("slide wipes at 4x CPU throttle (ms per frame):");
for (const s of motion) console.log(`  ${String(s.slide).padStart(2)} ${s.kind.padEnd(28)} worst ${s.worst.toFixed(1)}  frames>20ms: ${s.over20}${s.slowAt.length ? ` at ${s.slowAt.join(", ")} ms` : ""}`);
console.log(`screenshots in ${out}`);
if (problems.length) {
  console.error([...new Set(problems)].slice(0, 10).join("\n"));
  process.exit(1);
}
console.log("no external requests, no console errors");
