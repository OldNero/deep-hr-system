// Captures the shadcn dashboard-01 reference at the widths and themes the
// migration is measured against.
//
// Usage: node scripts/ui-reference-shots.mjs
// Writes docs/ui/reference/dashboard-01/shots/dashboard-01-<width>-<theme>.png
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const URL = 'https://ui.shadcn.com/view/new-york-v4/dashboard-01';
const OUT = 'docs/ui/reference/dashboard-01/shots';
const WIDTHS = [390, 768, 1024, 1440];
const HEIGHTS = { 390: 844, 768: 1024, 1024: 768, 1440: 900 };

fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
});

for (const theme of ['light', 'dark']) {
  for (const width of WIDTHS) {
    const page = await browser.newPage({
      viewport: { width, height: HEIGHTS[width] },
      colorScheme: theme,
      deviceScaleFactor: 1,
    });
    await page.goto(URL, { waitUntil: 'networkidle', timeout: 90_000 });
    await page.waitForTimeout(2500);
    if (theme === 'dark') {
      // The viewer honours the OS scheme; force the class too in case it does not.
      await page.evaluate(() => document.documentElement.classList.add('dark'));
      await page.waitForTimeout(500);
    }
    const file = path.join(OUT, `dashboard-01-${width}-${theme}.png`);
    await page.screenshot({ path: file, fullPage: false });
    console.log('saved', file);
    await page.close();
  }
}

await browser.close();
