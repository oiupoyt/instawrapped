// Story controls on an emulated touch phone:
//   node e2e/interactions.mjs [url] [zip]
// auto-advance, hold to pause, swipe both ways, arrow keys, the help sheet
// pausing playback, hide-names changing the card, and the PNG download.

import { chromium } from "playwright-core";
import { resolve } from "node:path";
import { statSync } from "node:fs";

const url = process.argv[2] ?? "http://127.0.0.1:8099/";
const zip = resolve(process.argv[3] ?? "../exports/demo-export.zip");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium" });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  acceptDownloads: true,
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });
const slideNo = async () => Number((await page.getAttribute(".frame", "aria-label")).match(/slide (\d+)/)[1]);
const touch = (type, x, y) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });

await page.goto(url);
await page.setInputFiles("input[type=file][accept]", zip);
await page.waitForSelector(".play");
await page.click(".play");
await page.waitForSelector(".frame");

// Slide 1 runs 6.5 s, then advances on its own.
await page.waitForTimeout(7200);
check("auto-advance after 6.5 s", (await slideNo()) === 2, `on slide ${await slideNo()}`);

// Hold: press and keep the finger down past a full slide duration.
await touch("touchStart", 200, 500);
await page.waitForTimeout(400);
const pausedText = await page.textContent(".status");
await page.waitForTimeout(7000);
const heldOn = await slideNo();
await touch("touchEnd");
check("hold pauses", pausedText === "Paused" && heldOn === 2, `status "${pausedText}", slide ${heldOn}`);
check("release does not navigate", (await slideNo()) === 2);

// Swipe left = next, swipe right = previous.
for (const [from, to, want] of [
  [320, 60, 3],
  [60, 320, 2],
]) {
  await touch("touchStart", from, 500);
  for (let i = 1; i <= 6; i++) await touch("touchMove", from + ((to - from) * i) / 6, 505);
  await touch("touchEnd");
  await page.waitForTimeout(700);
  check(`swipe ${from > to ? "left" : "right"}`, (await slideNo()) === want, `on slide ${await slideNo()}`);
}

// Tap zones: left third goes back, right side forward.
await page.touchscreen.tap(330, 500);
await page.waitForTimeout(600);
check("tap right = next", (await slideNo()) === 3);
await page.touchscreen.tap(40, 500);
await page.waitForTimeout(600);
check("tap left = previous", (await slideNo()) === 2);

// Keyboard.
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(600);
check("ArrowRight", (await slideNo()) === 3);
await page.keyboard.press("ArrowLeft");
await page.waitForTimeout(600);
check("ArrowLeft", (await slideNo()) === 2);

// Help sheet on the time slide pauses the story.
const total = Number((await page.getAttribute(".frame", "aria-label")).match(/of (\d+)/)[1]);
await page.keyboard.press("Space");
while ((await slideNo()) < total - 1) {
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(150);
}
await page.keyboard.press("Space");
await page.waitForTimeout(600);
await page.click("button.how");
await page.waitForTimeout(7000);
const sheet = await page.isVisible("[role=dialog]");
check("help sheet opens and pauses", sheet && (await slideNo()) === total - 1, `slide ${await slideNo()}`);
await page.click("[role=dialog] button");

// Summary card: hide names changes the image; Save PNG downloads it.
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(1500);
const before = await page.$eval("canvas.card", (c) => c.toDataURL());
await page.click(".toggle");
await page.waitForTimeout(500);
const after = await page.$eval("canvas.card", (c) => c.toDataURL());
check("hide names redraws card", before !== after);
const [download] = await Promise.all([page.waitForEvent("download"), page.click("button.primary")]);
const file = await download.path();
check("save PNG downloads", download.suggestedFilename() === "instawrapped-2025.png" && statSync(file).size > 20000,
  `${download.suggestedFilename()} ${statSync(file).size} bytes`);

// Escape leaves the story.
await page.keyboard.press("Escape");
check("Escape exits", await page.isVisible(".play"));

await browser.close();
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
