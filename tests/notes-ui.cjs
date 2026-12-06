const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const base = process.env.BLOG_URL || 'http://127.0.0.1:3000';
const adminToken = process.env.TEST_ADMIN_TOKEN || 'local-only-admin';
const marker = `NOTE UI 测试 ${Date.now()} <img src=x onerror="window.__noteUnsafe=true">`;
const screenshotDir = process.env.BLOG_SCREENSHOT_DIR;

async function cleanup() {
  const response = await fetch(`${base}/api/notes?limit=100&offset=0`);
  if (!response.ok) return;
  const data = await response.json();
  await Promise.all(data.notes.filter(note => note.content.includes('NOTE UI 测试 ')).map(note =>
    fetch(`${base}/api/admin/notes/${note.id}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` },
    }),
  ));
}

(async () => {
  await cleanup();
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
  const wall = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const admin = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  wall.on('pageerror', error => errors.push(error.message));
  admin.on('pageerror', error => errors.push(error.message));
  if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });
  try {
    await wall.goto(`${base}/notes.html`, { waitUntil: 'domcontentloaded' });
    await wall.waitForFunction(() => document.querySelector('#notesEmpty')?.textContent.includes('还没有'));
    assert.equal(await wall.locator('.nav-link.active').innerText(), '碎碎念');
    assert.equal(await wall.locator('.site-footer-admin').getAttribute('href'), '/admin.html');
    console.log('PASS public notes page, active navigation and empty state');

    for (const route of ['/', '/about.html', '/projects.html']) {
      await wall.goto(base + route, { waitUntil: 'domcontentloaded' });
      const link = wall.locator('.nav-links a', { hasText: '碎碎念' });
      await link.waitFor();
      assert.match(await link.getAttribute('href'), /notes\.html$/);
    }
    console.log('PASS notes navigation on home, about and projects');

    await wall.goto(`${base}/posts/article-67`, { waitUntil: 'domcontentloaded' });
    await wall.locator('.article-toc').waitFor();
    assert.match(await wall.locator('.article-meta').innerText(), /随笔/);
    assert.doesNotMatch(await wall.locator('.article-meta').innerText(), /碎碎念/);
    assert.equal(await wall.locator('.nav-links a', { hasText: '碎碎念' }).count(), 0);
    assert.doesNotMatch(await wall.locator('.article-toc').innerText(), /碎碎念/);
    console.log('PASS article 67 is an essay without notes navigation or category group');

    await admin.goto(`${base}/admin.html`, { waitUntil: 'domcontentloaded' });
    await admin.locator('#adminToken').fill(adminToken);
    await admin.locator('#adminLoginButton').click();
    await admin.locator('#adminApp').waitFor({ state: 'visible' });
    assert(await admin.locator('#noteForm').isVisible());
    assert(await admin.locator('#noteDate').inputValue());
    assert(await admin.locator('#noteTime').inputValue());
    assert(await admin.locator('#noteMood').evaluate(element => element.checkValidity()));

    async function addNote(date, time, mood, content) {
      await admin.locator('#noteDate').fill(date);
      await admin.locator('#noteTime').fill(time);
      await admin.locator('#noteMood').fill(mood);
      await admin.locator('#noteContent').fill(content);
      await admin.locator('#noteSubmit').click();
      await admin.locator('#noteStatus[data-tone="success"]').waitFor();
    }

    await addNote('2026-12-01', '18:30', '开心', marker);
    await addNote('2026-11-30', '07:45', '', `${marker} 第二张便签`);
    await addNote('2026-11-29', '23:05', '平静', `${marker} 第三张便签`);
    if (screenshotDir) await admin.screenshot({ path: path.join(screenshotDir, 'notes-admin.png'), fullPage: true });
    await wall.goto(`${base}/notes.html`, { waitUntil: 'domcontentloaded' });
    const firstCard = wall.locator('.note-card', { hasText: marker }).first();
    await firstCard.waitFor();
    assert.equal(await wall.locator('.note-card').count(), 3);
    assert.equal(await wall.locator('#notesCount').innerText(), '3 张便签');
    assert.match(await firstCard.innerText(), /2026年12月1日/);
    assert.match(await firstCard.innerText(), /18:30/);
    assert.match(await firstCard.innerText(), /开心/);
    assert.equal(await firstCard.locator('img').count(), 0);
    assert.equal(await wall.evaluate(() => window.__noteUnsafe), undefined);
    const moodlessCard = wall.locator('.note-card', { hasText: `${marker} 第二张便签` });
    assert.equal(await moodlessCard.locator('.note-card-mood').count(), 0);
    if (screenshotDir) await wall.screenshot({ path: path.join(screenshotDir, 'notes-wall-desktop.png'), fullPage: true });
    console.log('PASS publishing shows date, mood and inert text on the sticky-note wall');

    let adminCard = admin.locator('.admin-note-item', { hasText: marker }).first();
    await adminCard.getByRole('button', { name: '编辑', exact: true }).click();
    await admin.locator('#noteDate').fill('2026-12-02');
    await admin.locator('#noteTime').fill('09:10');
    await admin.locator('#noteMood').fill('平静');
    await admin.locator('#noteContent').fill(`${marker} 修改后`);
    await admin.locator('#noteSubmit').click();
    await admin.locator('#noteStatus[data-tone="success"]').waitFor();
    await wall.goto(`${base}/notes.html`, { waitUntil: 'domcontentloaded' });
    const edited = wall.locator('.note-card', { hasText: `${marker} 修改后` });
    await edited.waitFor();
    assert.match(await edited.innerText(), /2026年12月2日/);
    assert.match(await edited.innerText(), /09:10/);
    assert.match(await edited.innerText(), /平静/);
    console.log('PASS editing updates the public card');

    await wall.setViewportSize({ width: 400, height: 850 });
    assert(await wall.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (screenshotDir) await wall.screenshot({ path: path.join(screenshotDir, 'notes-wall-mobile.png'), fullPage: true });
    console.log('PASS 400px sticky-note wall without horizontal overflow');

    adminCard = admin.locator('.admin-note-item', { hasText: `${marker} 修改后` });
    admin.once('dialog', dialog => dialog.accept());
    await adminCard.getByRole('button', { name: '删除', exact: true }).click();
    await admin.locator('#noteStatus[data-tone="success"]').waitFor();
    await wall.goto(`${base}/notes.html`, { waitUntil: 'domcontentloaded' });
    assert.equal(await wall.locator('.note-card', { hasText: `${marker} 修改后` }).count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS deletion and no browser runtime errors');
  } finally {
    await browser.close();
    await cleanup();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
