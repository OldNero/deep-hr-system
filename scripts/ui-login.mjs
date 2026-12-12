// Signs in once and stores the session cookie for the screenshot scripts, so
// repeated runs never trip the login rate limit.
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE || 'http://127.0.0.1:5173';
const EMAIL = process.env.UI_EMAIL || 'ui@demo.local';
const PASSWORD = process.env.UI_PASSWORD || 'Demo-Passw0rd!';
const STATE = '.tmp-ui-state.json';

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
});
const context = await browser.newContext();
const page = await context.newPage();
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
const login = page.getByRole('button', { name: /تسجيل الدخول|Sign in/ });
if (await login.count()) {
  const inputs = page.locator('input');
  await inputs.nth(0).fill(EMAIL);
  await inputs.nth(1).fill(PASSWORD);
  await login.first().click();
  await page.waitForTimeout(2500);
}
const ok = (await page.locator('[data-slot="sidebar"]').count()) > 0;
fs.writeFileSync(STATE, JSON.stringify(await context.storageState(), null, 1));
console.log(ok ? 'session saved' : 'session NOT saved (login failed)');
await browser.close();
