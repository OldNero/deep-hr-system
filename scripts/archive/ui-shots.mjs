// Captures the application at the widths and themes the shadcn conversion is
// measured against. Requires a running server (default http://127.0.0.1:4311)
// and a sign-in account (see scripts/ui-seed.mjs).
//
// Usage:
//   node scripts/ui-shots.mjs
//   BASE=http://127.0.0.1:5173 UI_EMAIL=... UI_PASSWORD=... node scripts/ui-shots.mjs
//
// Writes docs/ui/shots/<page>-<width>-<theme>.png
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE || 'http://127.0.0.1:4311';
const EMAIL = process.env.UI_EMAIL || 'ui@demo.local';
const PASSWORD = process.env.UI_PASSWORD || 'Demo-Passw0rd!';
const OUT = 'docs/ui/shots';
const WIDTHS = [390, 768, 1024, 1440];
const HEIGHTS = { 390: 844, 768: 1024, 1024: 768, 1440: 900 };

const PAGES = [
  ['dashboard', 'لوحة المعلومات'],
  ['statistics', 'الإحصاءات'],
  ['reports', 'التقارير'],
  ['employees', 'الموظفون'],
  ['branches', 'الفروع'],
  ['documents', 'الوثائق والعقود'],
  ['candidates', 'المرشحون'],
  ['vacancies', 'الوظائف الشاغرة'],
  ['applications', 'طلبات التوظيف'],
  ['interviews', 'المقابلات'],
  ['offers', 'عروض العمل'],
  ['attendance', 'الحضور والانصراف'],
  ['zkteco', 'بصمة ZKTeco'],
  ['shifts', 'الورديات'],
  ['leave', 'الإجازات'],
  ['finance', 'الشؤون المالية'],
  ['end-of-service', 'تصفية نهاية الخدمة'],
  ['forms', 'نماذج أبو مهل'],
  ['reminders', 'التنبيهات'],
  ['imports', 'استيراد البيانات'],
  ['trash', 'سلة المحذوفات'],
  ['audit', 'سجل النشاط'],
  ['settings', 'الإعدادات'],
];

fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
});

const signIn = async (page) => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const hasLogin = await page.getByRole('button', { name: /تسجيل الدخول/ }).count();
  if (!hasLogin) return;
  const inputs = page.locator('form input');
  await inputs.nth(0).fill(EMAIL);
  await inputs.nth(1).fill(PASSWORD);
  await page.getByRole('button', { name: /تسجيل الدخول/ }).first().click();
  await page.waitForTimeout(3000);
};

const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
let failures = 0;

for (const theme of ['light', 'dark']) {
  for (const width of WIDTHS) {
    const page = await browser.newPage({
      viewport: { width, height: HEIGHTS[width] },
      colorScheme: theme,
      deviceScaleFactor: 1,
    });
    await signIn(page);
    if (theme === 'dark') {
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.waitForTimeout(400);
    }

    for (const [slug, label] of PAGES) {
      if (only && !only.includes(slug)) continue;
      const button = page.locator('button', { hasText: label }).first();
      if (!(await button.count())) {
        console.log('missing nav', slug);
        failures += 1;
        continue;
      }
      await button.click({ timeout: 5000 }).catch(() => { failures += 1; });
      await page.waitForTimeout(900);
      const file = path.join(OUT, `${slug}-${width}-${theme}.png`);
      await page.screenshot({ path: file, fullPage: false });
      console.log('saved', file);
    }
    await page.close();
  }
}

await browser.close();
console.log(failures ? `finished with ${failures} navigation failures` : 'finished cleanly');
