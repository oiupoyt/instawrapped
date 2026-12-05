// Story controls on an emulated touch phone:
//   node e2e/interactions.mjs [url] [zip]
// auto-advance, hold to pause, swipe both ways, arrow keys, the help sheet
// pausing playback, hide-names changing the card, and the PNG download.

import { chromium } from "playwright-core";
import { resolve } from "node:path";
import { statSync } from "node:fs";

const url = process.argv[2] ?? "http://127.0.0.1:8099/";
const zip = resolve(process.argv[3] ?? "../exports/demo-export.zip");
const site = new URL(url).origin + "/";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium" });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  acceptDownloads: true,
  permissions: ["clipboard-read", "clipboard-write"],
});
// Records the music sections the page schedules, to check them without hearing them.
await ctx.addInitScript(() => {
  window.__music = [];
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (this.buffer && this.buffer.duration > 5) {
      const d = this.buffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < d.length; i += 64) sum += d[i] * d[i];
      window.__music.push({ when: args[0] ?? 0, seconds: this.buffer.duration, channels: this.buffer.numberOfChannels, rms: Math.sqrt(sum / (d.length / 64)) });
    }
    return start.apply(this, args);
  };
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

// Guide: "Show me how" lands on step 1 (not the bottom of the page), Next
// walks all six steps, and the last step leads to the drop zone.
const inView = (sel) =>
  page.$eval(sel, (el) => {
    const r = el.getBoundingClientRect();
    return r.top >= -2 && r.top < innerHeight;
  });
await page.waitForTimeout(800);
await page.click("text=Show me how");
await page.waitForTimeout(900);
check("Show me how scrolls to the guide", await inView("#how"));
const stepLabel = () => page.getAttribute("article.card", "aria-label");
const firstStep = await stepLabel();
for (let s = 0; s < 5; s++) {
  await page.click("text=Next step");
  await page.waitForTimeout(150);
}
const lastStep = await stepLabel();
check("guide walks six steps", firstStep.startsWith("Step 1 of 6") && lastStep.startsWith("Step 6 of 6"), `${firstStep} -> ${lastStep}`);
await page.click('.guide button:has-text("Back")');
check("guide Back works", (await stepLabel()).startsWith("Step 5 of 6"));
await page.click('.guide button:has-text("Next step")');
await page.click('.guide button:has-text("I have my zip")');
await page.waitForTimeout(900);
check("last step leads to the drop zone", await inView("#load-title"));
await page.click("text=Show all steps at once");
check("all-steps list shows six", (await page.$$(".guide .list li")).length === 6);
await page.evaluate(() => scrollTo(0, 0));
await page.click(".ctas >> text=I have my zip");
await page.waitForTimeout(900);
check("I have my zip scrolls to the drop zone", await inView("#load-title"));

await page.setInputFiles("input[type=file][accept]", zip);
await page.waitForSelector(".play");
await page.click(".play");
await page.waitForSelector(".frame");
// The opening slide shows your profile photo, read from inside the zip.
const photo = await page
  .waitForSelector(".avatar img", { timeout: 5000 })
  .then((el) => el.evaluate((i) => ({ src: i.src, w: i.naturalWidth })), () => null);
check("profile photo from the export", photo !== null && photo.src.startsWith("blob:") && photo.w > 0, JSON.stringify(photo));

// Fullscreen: Play enters it on a touch device; the toggle leaves and re-enters.
const isFull = () => page.evaluate(() => document.fullscreenElement !== null);
check("Play goes fullscreen on a phone", await isFull());
await page.click('button[aria-label="Exit full screen"]');
await page.waitForTimeout(300);
const leftFull = !(await isFull());
await page.click('button[aria-label="Full screen"]');
await page.waitForTimeout(300);
check("fullscreen toggle leaves and re-enters", leftFull && (await isFull()));

// Slide 1 runs 6.5 s, then advances on its own.
await page.waitForTimeout(7200);
check("auto-advance after 6.5 s", (await slideNo()) === 2, `on slide ${await slideNo()}`);

// Music: the intro was rendered while the year was picked and is playing by
// now; the next section is already scheduled to start exactly 4 bars later.
const musicState = () => page.$eval('button[aria-label="Music"]', (b) => b.dataset.music);
const sections = await page.evaluate(() => window.__music);
const gap = sections.length >= 2 ? sections[1].when - sections[0].when : null;
check(
  "music plays its sections back to back",
  (await musicState()) === "playing" &&
    sections[0]?.channels === 2 &&
    sections.every((x) => x.rms > 0.02) &&
    gap !== null &&
    Math.abs(gap - (4 * 4 * 60) / 112) < 0.001,
  `${sections.length} scheduled, intro->verse ${gap?.toFixed(4)} s, rms ${sections.map((x) => x.rms.toFixed(3)).join("/")}`,
);

// Hold: press and keep the finger down past a full slide duration.
await touch("touchStart", 200, 500);
await page.waitForTimeout(400);
const pausedText = await page.textContent(".status");
const heldMusic = await musicState();
await page.waitForTimeout(7000);
const heldOn = await slideNo();
await touch("touchEnd");
check("hold pauses", pausedText === "Paused" && heldOn === 2, `status "${pausedText}", slide ${heldOn}`);
check("release does not navigate", (await slideNo()) === 2);
check("music ducks while held", heldMusic === "ducked", heldMusic);

// Pause silences the music; mute lasts for this tab only.
await page.click('button[aria-label="Pause"]');
await page.waitForTimeout(400);
const pausedMusic = await musicState();
await page.click('button[aria-label="Play"]');
await page.waitForTimeout(300);
const resumedMusic = await musicState();
check("music pauses and resumes with the story", pausedMusic === "paused" && resumedMusic === "playing", `${pausedMusic} -> ${resumedMusic}`);
await page.click('button[aria-label="Music"]');
const muted = await musicState();
const stored = await page.evaluate(() => localStorage.length + sessionStorage.length);
await page.click('button[aria-label="Music"]');
await page.waitForTimeout(300);
check("music mutes and unmutes, storing nothing", muted === "off" && stored === 0 && (await musicState()) === "playing", `${muted}, ${stored} stored items`);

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
// The photo is drawn top right when names show, and gone with Hide names on.
const corner = () =>
  page.$eval("canvas.card", (c) => {
    const d = c.getContext("2d").getImageData(c.width - 80 - 95, 80 + 115, 1, 1).data;
    return [d[0], d[1], d[2]];
  });
const hidden = await corner();
await page.click(".toggle");
await page.waitForTimeout(500);
const shown = await corner();
check("card photo shows, and hides with names", JSON.stringify(shown) !== JSON.stringify(hidden), `shown ${shown} hidden ${hidden}`);
await page.click(".toggle");
await page.waitForTimeout(300);
const [download] = await Promise.all([page.waitForEvent("download"), page.click(".row >> text=Save PNG")]);
const file = await download.path();
check("save PNG downloads", download.suggestedFilename() === "instawrapped-2025.png" && statSync(file).size > 20000,
  `${download.suggestedFilename()} ${statSync(file).size} bytes`);

// Share my wrapped: this browser can't share files, so the panel opens.
const cardSlide = await slideNo();
await page.click('button:has-text("Share my wrapped")');
// The image is encoded (and a system share attempted) before the panel shows.
// It must open right away: a tap that does nothing for seconds reads as broken.
const shareT0 = Date.now();
const opened = await page.waitForSelector("#share-title", { timeout: 1000 }).then(() => true, () => false);
const why = opened
  ? `${Date.now() - shareT0} ms`
  : await page.evaluate(() => {
      const h = document.querySelector("#share-title");
      if (!h) return `no heading; dialogs=${document.querySelectorAll("[role=dialog]").length}`;
      const r = h.getBoundingClientRect();
      const s = getComputedStyle(h.closest("[role=dialog]"));
      return `top=${Math.round(r.top)} h=${Math.round(r.height)} vis=${s.visibility} op=${s.opacity} disp=${s.display}`;
    });
check("share panel opens", opened, why);
await page.click('[role=dialog] button:has-text("Copy image")');
await page.waitForTimeout(400);
const clipTypes = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((i) => i.types));
check("copy image puts a PNG on the clipboard", clipTypes.includes("image/png"), clipTypes.join(","));
const appLinks = await page.$$eval("[role=dialog] .apps a", (as) => as.map((a) => a.href));
check("share apps carry the site link", appLinks.length === 4 && appLinks.every((h) => h.includes(encodeURIComponent(site))), `${appLinks.length} links`);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
check("Escape closes the panel and stays on the card", !(await page.isVisible("[role=dialog]")) && (await slideNo()) === cardSlide);

// Last slide: invite friends. The link is the site address and nothing else.
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(1500);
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

// Close leaves the story and fullscreen.
await page.click('button[aria-label="Close"]');
await page.waitForTimeout(300);
check("Close exits the story and fullscreen", (await page.isVisible(".play")) && !(await isFull()));

// Escape leaves the story too (keyboard users are not in fullscreen unless they ask).
await page.click(".play");
await page.waitForSelector(".frame");
if (await isFull()) {
  await page.click('button[aria-label="Exit full screen"]');
  await page.waitForTimeout(300);
}
await page.keyboard.press("Escape");
check("Escape exits", await page.isVisible(".play"));

await browser.close();
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
