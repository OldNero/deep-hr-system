import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
});
for (const theme of ['light', 'dark']) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: theme });
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  if (theme === 'dark') {
    await page.evaluate(() => { document.documentElement.classList.add('dark'); document.documentElement.dataset.theme = 'dark'; });
    await page.waitForTimeout(400);
  }
  await page.screenshot({ path: `docs/ui/shots/login-1440-${theme}.png` });
  const errors = [];
  await page.on('pageerror', error => errors.push(error.message));
  console.log(theme, 'title:', await page.title(), 'errors:', errors.length);
  await page.close();
}
await browser.close();
