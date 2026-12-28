// Screenshots the development component gallery (Phase 1 verification surface)
// at the reference widths, light and dark.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE || 'http://127.0.0.1:5173';
const OUT = 'docs/ui/shots';
const WIDTHS = [390, 768, 1024, 1440];
const HEIGHTS = { 390: 844, 768: 1024, 1024: 768, 1440: 900 };

fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
});

for (const theme of ['light', 'dark']) {
  for (const width of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: HEIGHTS[width] }, colorScheme: theme, deviceScaleFactor: 1 });
    await page.goto(`${BASE}/#dev/components`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    if (theme === 'dark') {
      await page.evaluate(() => { document.documentElement.classList.add('dark'); document.documentElement.dataset.theme = 'dark'; });
      await page.waitForTimeout(500);
    }
    const file = path.join(OUT, `gallery-${width}-${theme}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log('saved', file);
    await page.close();
  }
}

await browser.close();

