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
  permissions: ["clipboard-read", "clipboard-write"],
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });
const slideNo = async () => Number((await page.getAttribute(".frame", "aria-label")).match(/slide (\d+)/)[1]);
const touch = (type, x, y) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });

// Link preview and tab icon, as a crawler or browser would fetch them.
const head = await (await fetch(url)).text();
const meta = (p) => head.match(new RegExp(`<meta (?:property|name)="${p}" content="([^"]*)"`))?.[1];
const ogImage = meta("og:image");
check("og:image is absolute", ogImage === new URL("og.png", url).href, ogImage);
check("twitter card is large", meta("twitter:card") === "summary_large_image");
const ogRes = await fetch(ogImage);
check(
  "og.png is loadable cross-origin",
  ogRes.ok && ogRes.headers.get("content-type") === "image/png" && ogRes.headers.get("cross-origin-resource-policy") === "cross-origin",
  `${ogRes.status} ${ogRes.headers.get("cross-origin-resource-policy")}`,
);
const icon = await fetch(new URL("icon.svg", url));
check("tab icon served", icon.ok && icon.headers.get("content-type")?.startsWith("image/svg+xml"), String(icon.status));

await page.goto(url);
const tabIcon = await page.$eval('link[rel="icon"]', (l) => l.href);
check("page links the tab icon", tabIcon.endsWith("/icon.svg"), tabIcon);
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
// Slides are found by content, not position, so adding slides doesn't break this.
await page.keyboard.press("Space");
while (!(await page.isVisible("button.how"))) {
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(250);
}
const timeSlide = await slideNo();
await page.keyboard.press("Space");
await page.waitForTimeout(2200);
await page.click("button.how");
await page.waitForTimeout(7000);
const sheet = await page.isVisible("[role=dialog]");
check("help sheet opens and pauses", sheet && (await slideNo()) === timeSlide, `slide ${await slideNo()}`);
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

// Last slide: invite friends. The link is the site address and nothing else.
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(1500);
const site = new URL(url).origin + "/";
const qrLabel = await page.getAttribute("svg.qr", "aria-label");
check("invite slide QR encodes the site", qrLabel === `QR code that opens ${site}`, qrLabel ?? "no QR");
await page.click("text=Copy link");
await page.waitForTimeout(300);
const clip = await page.evaluate(() => navigator.clipboard.readText());
const copied = await page.textContent(".status");
check("copy link", clip === site && copied.includes("Link copied"), `clipboard "${clip}"`);
const hrefs = await page.$$eval(".targets a", (as) => as.map((a) => [a.textContent, a.href, a.target, a.rel]));
const enc = encodeURIComponent(site);
check(
  "share targets carry only the link",
  hrefs.length === 4 && hrefs.every(([, h, t, rel]) => h.includes(enc) && !/nikhil|katR/i.test(decodeURIComponent(h)) && (h.startsWith("mailto:") || (t === "_blank" && rel.includes("noopener")))),
  hrefs.map(([n]) => n).join(", "),
);

// Escape leaves the story.
await page.keyboard.press("Escape");
check("Escape exits", await page.isVisible(".play"));

await browser.close();
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
