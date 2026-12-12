import fs from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE || 'http://127.0.0.1:5173';
const STATE = '.tmp-ui-state.json';

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  ...(fs.existsSync(STATE) ? { storageState: STATE } : {}),
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);

const before = await page.evaluate(() => ({
  dir: document.documentElement.dir,
  sidebarSide: document.querySelector('[data-slot="sidebar"]')?.getAttribute('data-side'),
}));

await page.getByRole('button', { name: /^EN$|^عربي$/ }).first().click();
await page.waitForTimeout(1500);
await page.screenshot({ path: 'docs/ui/shots/shell-1440-en.png' });

const after = await page.evaluate(() => {
  const sidebar = document.querySelector('[data-slot="sidebar"]');
  const inset = document.querySelector('[data-slot="sidebar-inset"]');
  const s = sidebar ? sidebar.getBoundingClientRect() : null;
  const i = inset ? inset.getBoundingClientRect() : null;
  return {
    dir: document.documentElement.dir,
    sidebarSide: sidebar?.getAttribute('data-side'),
    sidebarX: s ? Math.round(s.x) : null,
    insetX: i ? Math.round(i.x) : null,
    searchPlaceholder: document.querySelector('input[type="search"], input')?.getAttribute('placeholder') || '',
  };
});

console.log(JSON.stringify({ before, after, errors }, null, 1));
await browser.close();
