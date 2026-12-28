import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:5173/#dev/components', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

const info = await page.evaluate(() => {
  const pick = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      h: Math.round(r.height), w: Math.round(r.width),
      radius: cs.borderRadius, font: `${cs.fontSize}/${cs.lineHeight}`,
      pad: cs.padding, bg: cs.backgroundColor, border: cs.borderTopWidth,
      shadow: cs.boxShadow.split(',')[0],
      color: cs.color,
    };
  };
  const byText = (text, tag = 'button') =>
    [...document.querySelectorAll(tag)].find(el => (el.textContent || '').trim() === text);
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { h: Math.round(r.height), radius: cs.borderRadius, bg: cs.backgroundColor, border: cs.borderTopWidth, font: cs.fontSize };
  };
  return {
    primary: box(byText('حفظ')) ?? box(document.querySelector('[data-slot="button"]')),
    secondary: box(byText('ثانوي')),
    destructive: box(byText('حذف')),
    outline: box(byText('محدد')),
    sm: box(byText('صغير')),
    input: pick('[data-slot="input"]'),
    textarea: pick('textarea'),
    badgeDefault: pick('[data-slot="badge"]'),
    tabsList: pick('[data-slot="tabs-list"]'),
    tabsTrigger: pick('[data-slot="tabs-trigger"]'),
    tableHead: pick('[data-slot="table-head"]'),
    card: pick('[data-slot="card"]'),
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
