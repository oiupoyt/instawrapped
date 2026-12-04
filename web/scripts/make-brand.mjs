// Renders the brand images into public/ with headless Chromium:
//   og.png (1200x630 link preview), apple-touch-icon.png (180),
//   icon-192.png / icon-512.png (web app manifest), favicon-32.png.
// Sources: brand/og.html and public/icon.svg. Run: node scripts/make-brand.mjs

import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pub = resolve(root, "public");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium" });

const og = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await og.goto(pathToFileURL(resolve(root, "brand/og.html")).href);
await og.evaluate(() => document.fonts.ready);
await og.waitForTimeout(300);
await og.screenshot({ path: resolve(pub, "og.png") });

const svg = readFileSync(resolve(pub, "icon.svg"), "utf8");
for (const [size, name, square] of [
  [180, "apple-touch-icon.png", true],
  [192, "icon-192.png", false],
  [512, "icon-512.png", false],
  [32, "favicon-32.png", false],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  // iOS rounds the corners itself, so the touch icon is drawn full-bleed.
  const body = square ? svg.replace(/rx="15"/, 'rx="0"') : svg;
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${body.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`,
  );
  await page.screenshot({ path: resolve(pub, name), omitBackground: true });
  await page.close();
}

await browser.close();
console.log("wrote og.png, apple-touch-icon.png, icon-192.png, icon-512.png, favicon-32.png");
