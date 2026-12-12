import fs from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE || 'http://127.0.0.1:5173';
const STATE = '.tmp-ui-state.json';
const EMAIL = process.env.UI_EMAIL || 'ui@demo.local';
const PASSWORD = process.env.UI_PASSWORD || 'Demo-Passw0rd!';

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
const login = page.getByRole('button', { name: /تسجيل الدخول|Sign in/ });
if (await login.count()) {
  const inputs = page.locator('input');
  await inputs.nth(0).fill(EMAIL);
  await inputs.nth(1).fill(PASSWORD);
  await login.first().click();
  await page.waitForTimeout(2500);
  fs.writeFileSync(STATE, JSON.stringify(await context.storageState(), null, 1));
}

const results = {};
const shot = async (name) => {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `docs/ui/shots/shell-${name}.png` });
  results[name] = {
    sidebar: await page.locator('[data-slot="sidebar"]').count(),
    trigger: await page.locator('[data-sidebar="trigger"]').count(),
    inset: await page.locator('[data-slot="sidebar-inset"]').count(),
  };
};

await shot('1440');
await page.locator('[data-sidebar="trigger"]').first().click();
await shot('1440-collapsed');
await page.locator('[data-sidebar="trigger"]').first().click();
await page.waitForTimeout(400);

await page.setViewportSize({ width: 1024, height: 768 });
await shot('1024');

await page.setViewportSize({ width: 390, height: 844 });
await shot('390');
await page.locator('[data-sidebar="trigger"]').first().click();
await page.waitForTimeout(800);
await page.screenshot({ path: 'docs/ui/shots/shell-390-sheet.png' });
results.sheet = { dialog: await page.locator('[role="dialog"]').count() };

results.errors = errors;
console.log(JSON.stringify(results, null, 1));
await browser.close();
