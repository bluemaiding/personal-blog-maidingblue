const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const base = process.env.BLOG_URL || 'http://127.0.0.1:3000';
const adminToken = process.env.TEST_ADMIN_TOKEN || 'local-only-admin';
const marker = `UI 测试 ${Date.now()} <img src=x onerror="window.__guestbookUnsafe=true">`;
const screenshotDir = process.env.BLOG_SCREENSHOT_DIR;

async function cleanup() {
  const headers = { Authorization: `Bearer ${adminToken}` };
  const response = await fetch(`${base}/api/admin/messages?limit=100&offset=0`, { headers });
  if (!response.ok) return;
  const data = await response.json();
  await Promise.all(data.messages.filter(message => message.content === marker).map(message =>
    fetch(`${base}/api/admin/messages/${message.id}`, { method: 'DELETE', headers }),
  ));
}

(async () => {
  await cleanup();
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const admin = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const runtimeErrors = [];
  page.on('pageerror', error => runtimeErrors.push(error.message));
  admin.on('pageerror', error => runtimeErrors.push(error.message));
  if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });
  try {
    await page.goto(`${base}/#contact`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelector('[data-total-visits]').textContent !== '—');
    assert(await page.locator('#guestbookForm').isVisible());
    assert(await page.locator('#guestbookWallTitle').isVisible());
    assert.equal(await page.locator('#guestbookFormStatus[data-tone="error"]').count(), 0);
    assert.equal(await page.locator('#guestbookContent').evaluate(element => element.validity.valid), false);
    console.log('PASS public form, statistics and required content');

    await page.locator('#guestbookNickname').fill('UI 测试访客');
    await page.locator('#guestbookContent').fill(marker);
    await page.locator('#guestbookSubmit').click();
    await page.locator('#guestbookFormStatus[data-tone="success"]').waitFor();
    assert.match(await page.locator('#guestbookFormStatus').innerText(), /审核通过/);
    assert.equal(await page.locator('.guestbook-message', { hasText: marker }).count(), 0);
    console.log('PASS browser submission enters moderation, not the public wall');

    await admin.goto(`${base}/admin.html`, { waitUntil: 'networkidle' });
    await admin.locator('#adminToken').fill(adminToken);
    await admin.locator('#adminLoginButton').click();
    await admin.locator('#adminApp').waitFor({ state: 'visible' });
    let card = admin.locator('.admin-message', { hasText: marker });
    await card.waitFor();
    await card.getByRole('button', { name: '公开', exact: true }).click();
    await admin.locator('#adminStatus[data-tone="success"]').waitFor();
    await admin.locator('#adminFilter').selectOption('approved');
    card = admin.locator('.admin-message', { hasText: marker });
    await card.waitFor();
    if (screenshotDir) await admin.screenshot({ path: path.join(screenshotDir, 'guestbook-admin.png'), fullPage: true });
    console.log('PASS admin login and approval');

    await page.locator('#guestbookRefresh').click();
    const publicMessage = page.locator('.guestbook-message', { hasText: marker });
    await publicMessage.waitFor();
    assert.equal(await publicMessage.locator('.guestbook-message-content').innerText(), marker);
    assert.equal(await publicMessage.locator('img').count(), 0);
    assert.equal(await page.evaluate(() => window.__guestbookUnsafe), undefined);
    if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, 'guestbook-desktop.png'), fullPage: true });
    console.log('PASS approved message is public and HTML remains inert text');

    const downloadPending = admin.waitForEvent('download');
    await admin.locator('#adminExport').click();
    const download = await downloadPending;
    const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    assert(exported.messages.some(message => message.content === marker));
    console.log('PASS admin JSON export downloads in the browser');

    await page.setViewportSize({ width: 400, height: 850 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, 'guestbook-mobile.png'), fullPage: true });
    console.log('PASS 400px guestbook layout has no horizontal overflow');

    await card.getByRole('button', { name: '撤下', exact: true }).click();
    await admin.locator('#adminStatus[data-tone="success"]').waitFor();
    await page.locator('#guestbookRefresh').click();
    await page.waitForFunction(text => ![...document.querySelectorAll('.guestbook-message-content')].some(element => element.textContent === text), marker);
    await admin.locator('#adminFilter').selectOption('rejected');
    card = admin.locator('.admin-message', { hasText: marker });
    await card.waitFor();
    console.log('PASS rejection immediately removes the public message');

    admin.once('dialog', dialog => dialog.accept());
    await card.getByRole('button', { name: '删除', exact: true }).click();
    await admin.locator('#adminStatus[data-tone="success"]').waitFor();
    assert.equal(await admin.locator('.admin-message', { hasText: marker }).count(), 0);
    console.log('PASS confirmed permanent deletion');
    assert.deepEqual(runtimeErrors, []);
    console.log('All guestbook browser checks passed.');
  } finally {
    await browser.close();
    await cleanup();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
