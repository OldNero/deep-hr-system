import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:5173/#dev/components', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

const info = await page.evaluate(() => {
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      w: Math.round(r.width), h: Math.round(r.height),
      font: `${cs.fontSize}/${cs.lineHeight} ${cs.fontWeight}`,
      bg: cs.backgroundColor, color: cs.color,
      radius: cs.borderRadius, pad: cs.padding, border: `${cs.borderWidth} ${cs.borderColor}`,
      shadow: cs.boxShadow.slice(0, 40),
    };
  };
  const buttons = [...document.querySelectorAll('button')].slice(0, 6);
  const cards = [...document.querySelectorAll('[data-slot="card"], .card')].slice(0, 2);
  return {
    primary: box(buttons[0]),
    secondary: box(buttons[1]),
    destructive: box(buttons.find(b => (b.textContent || '').includes('حذف'))),
    card: box(cards[0]),
    cardTitle: box(document.querySelector('[data-slot="card-title"]')),
    input: box(document.querySelector('input')),
    bodyFont: getComputedStyle(document.body).fontFamily,
    rootFont: getComputedStyle(document.documentElement).fontSize,
    radiusVar: getComputedStyle(document.documentElement).getPropertyValue('--radius').trim(),
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
