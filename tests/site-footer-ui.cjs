const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const base = process.env.BLOG_URL || 'http://127.0.0.1:3000';
const screenshotDir = process.env.BLOG_SCREENSHOT_DIR;
const routes = [
  '/', '/#articles', '/#wiki', '/#projects', '/#contact',
  '/about.html', '/projects.html', '/notes.html', '/posts/article-67.html', '/memory.html', '/admin.html',
];

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });
  try {
    for (const route of routes) {
      await page.goto(base + route, { waitUntil: 'domcontentloaded' });
      const footer = page.locator('[data-site-footer]');
      await footer.waitFor();
      await page.waitForFunction(() => {
        const value = document.querySelector('[data-site-footer] [data-total-visits]');
        return value && value.textContent !== '—';
      });
      assert.equal(await footer.count(), 1);
      assert.match(await footer.innerText(), /南京大学仙林校区/);
      assert.match(await footer.innerText(), /累计访问/);
      assert.equal(await footer.locator('[data-total-visits]').count(), 1);
      assert.equal(await footer.locator('.site-footer-admin').getAttribute('href'), '/admin.html');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      console.log(`PASS shared footer ${route}`);
    }

    await page.goto(base + '/#contact', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('[data-site-footer] [data-total-visits]')?.textContent !== '—');
    await page.waitForFunction(() => document.querySelector('#loader')?.classList.contains('done'));
    assert.equal(await page.locator('.guestbook-stats [data-total-visits]').count(), 0);
    assert.equal(await page.locator('#guestbookFormStatus[data-tone="error"]').count(), 0);
    if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, 'footer-contact-desktop.png'), fullPage: true });

    await page.goto(base + '/posts/article-67.html', { waitUntil: 'domcontentloaded' });
    await page.locator('[data-site-footer]').scrollIntoViewIfNeeded();
    if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, 'footer-article-desktop.png') });
    console.log('PASS visit count moved out of the guestbook header and article footer renders');

    await page.goto(base + '/memory.html', { waitUntil: 'domcontentloaded' });
    await page.locator('[data-site-footer]').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-site-footer] [data-total-visits]')?.textContent !== '—');
    const overlap = await page.evaluate(() => {
      const footer = document.querySelector('[data-site-footer]').getBoundingClientRect();
      const counter = document.querySelector('.counter').getBoundingClientRect();
      return !(footer.right < counter.left || footer.left > counter.right || footer.bottom < counter.top || footer.top > counter.bottom);
    });
    assert.equal(overlap, false);
    if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, 'footer-memory-desktop.png') });

    for (const route of ['/#contact', '/about.html', '/posts/article-67.html', '/memory.html']) {
      await page.goto(base + route, { waitUntil: 'domcontentloaded' });
      await page.setViewportSize({ width: 400, height: 850 });
      await page.locator('[data-site-footer]').waitFor();
      await page.waitForFunction(() => document.querySelector('[data-site-footer] [data-total-visits]')?.textContent !== '—');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      if (screenshotDir && route === '/#contact') {
        await page.waitForFunction(() => document.querySelector('#loader')?.classList.contains('done'));
        await page.screenshot({ path: path.join(screenshotDir, 'footer-contact-mobile.png'), fullPage: true });
      }
      if (screenshotDir && route === '/memory.html') {
        await page.screenshot({ path: path.join(screenshotDir, 'footer-memory-mobile.png') });
      }
      console.log(`PASS 400px footer ${route}`);
    }
    assert.deepEqual(errors, []);
    console.log('All shared footer browser checks passed.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
