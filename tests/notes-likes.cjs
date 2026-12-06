const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const base = process.env.BLOG_URL || 'http://127.0.0.1:3000';
const token = process.env.TEST_ADMIN_TOKEN || 'local-only-admin';
let noteId;

async function cleanup() {
  const data = await fetch(`${base}/api/notes?limit=100&offset=0`).then(r => r.json());
  await Promise.all(data.notes.filter(note => note.content.startsWith('LIKE 测试 ')).map(note =>
    fetch(`${base}/api/admin/notes/${note.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}`, Origin: base } }),
  ));
}
async function reaction(visitorToken, method = 'POST') {
  const response = await fetch(`${base}/api/notes/${noteId}/like`, {
    method,
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorToken }),
  });
  const data = await response.json();
  return { response, data };
}
async function current(visitorToken) {
  const data = await fetch(`${base}/api/notes?limit=100&offset=0`, { headers: { 'X-Visitor-Token': visitorToken } }).then(r => r.json());
  return data.notes.find(note => note.id === noteId);
}

(async () => {
  await cleanup();
  const visitorA = crypto.randomUUID();
  const visitorB = crypto.randomUUID();
  try {
    const created = await fetch(`${base}/api/admin/notes`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, Origin: base, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'LIKE 测试 便签', mood: '', notedOn: '2026-12-06', notedTime: '18:00' }),
    }).then(r => r.json());
    noteId = created.note.id;
    assert.equal((await current(visitorA)).likeCount, 0);
    assert.equal((await current(visitorA)).liked, false);
    assert.equal((await reaction(visitorA)).data.likeCount, 1);
    assert.equal((await reaction(visitorA)).data.likeCount, 1, 'repeat like must be idempotent');
    assert.equal((await current(visitorA)).liked, true);
    assert.equal((await current(visitorB)).liked, false);
    assert.equal((await reaction(visitorB)).data.likeCount, 2);
    assert.equal((await reaction(visitorA, 'DELETE')).data.likeCount, 1);
    assert.equal((await reaction(visitorA, 'DELETE')).data.likeCount, 1, 'repeat unlike must be idempotent');
    const exported = await fetch(`${base}/api/admin/export`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json());
    assert.equal(exported.notes.find(note => note.id === noteId).likeCount, 1);
    console.log('PASS two visitors, idempotent likes, cancellation and portable like counts');

    const browser = await chromium.launch({ headless: true, channel: 'chrome' });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
      await page.goto(`${base}/notes.html`, { waitUntil: 'domcontentloaded' });
      const button = page.locator('.note-like[data-note-id="' + noteId + '"]');
      await button.waitFor();
      assert.equal(await button.locator('.note-like-count').innerText(), '1');
      await button.click();
      await page.waitForFunction(id => document.querySelector(`.note-like[data-note-id="${id}"] .note-like-count`).textContent === '2', noteId);
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await button.waitFor();
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      await button.click();
      await page.waitForFunction(id => document.querySelector(`.note-like[data-note-id="${id}"] .note-like-count`).textContent === '1', noteId);
      assert.equal(await button.getAttribute('aria-pressed'), 'false');
      assert.notEqual(await page.locator('.time-directory').evaluate(el => getComputedStyle(el).transform), 'none');
      await page.setViewportSize({ width: 400, height: 850 });
      assert.equal(await page.locator('.time-directory').evaluate(el => getComputedStyle(el).transform), 'none');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      if (process.env.BLOG_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.BLOG_SCREENSHOT_DIR}/notes-likes.png`, fullPage: false });
      console.log('PASS browser like persists after reload, cancellation works, directory shifts only on desktop');
    } finally {
      await browser.close();
    }
    await cleanup();
    noteId = created.note.id;
    assert.equal((await reaction(visitorB)).response.status, 404);
    console.log('PASS deleted note rejects new likes and cleans up reactions');
  } finally {
    await cleanup();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
