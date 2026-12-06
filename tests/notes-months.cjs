const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const base = process.env.BLOG_URL || 'http://127.0.0.1:3000';
const token = process.env.TEST_ADMIN_TOKEN || 'local-only-admin';

async function cleanup() {
  const notes = [];
  for (let offset = 0; ; ) {
    const data = await fetch(`${base}/api/notes?limit=100&offset=${offset}`).then(r => r.json());
    notes.push(...data.notes);
    if (!data.hasMore) break;
    offset += data.notes.length;
  }
  await Promise.all(notes.filter(note => note.content.startsWith('MONTH 测试 ')).map(note =>
    fetch(`${base}/api/admin/notes/${note.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}`, Origin: base } }),
  ));
}

(async () => {
  await cleanup();
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const fixtures = Array.from({ length: 52 }, (_, index) => ({
      content: `MONTH 测试 ${String(index + 1).padStart(2, '0')}`,
      notedOn: '2026-01-15', notedTime: '12:00', mood: '',
    }));
    fixtures.push({ content: 'MONTH 测试 较早月份', notedOn: '2025-12-01', notedTime: '12:00', mood: '' });
    const created = await Promise.all(fixtures.map(fixture => fetch(`${base}/api/admin/notes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Origin: base, 'Content-Type': 'application/json' },
      body: JSON.stringify(fixture),
    }).then(async response => {
      const data = await response.json();
      assert.equal(response.status, 201, JSON.stringify(data));
      return data;
    })));
    assert.equal(created.length, 53);
    const monthApi = await fetch(`${base}/api/notes/months`).then(response => response.json());
    assert.deepEqual(monthApi.months, [
      { month: '2026-01', count: 52 },
      { month: '2025-12', count: 1 },
    ]);

    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(`${base}/notes.html`, { waitUntil: 'domcontentloaded' });
    await page.locator('.note-card', { hasText: 'MONTH 测试 50' }).waitFor();
    assert.equal(await page.locator('.notes-month').count(), 1);
    assert.equal(await page.locator('.notes-month-count').innerText(), '50 张便签');
    assert.equal(await page.locator('.time-directory a').count(), 2);
    assert.match(await page.locator('.time-directory a[data-month="2025-12"]').innerText(), /1 张/);
    await page.locator('.time-directory a[data-month="2025-12"]').click();
    await page.waitForFunction(() => document.querySelector('.notes-month-count')?.textContent === '52 张便签');
    assert(await page.locator('.time-directory a[data-month="2025-12"]').evaluate(link => link.classList.contains('active')));
    assert.equal(new URL(page.url()).hash, '#notes-month-2025-12');
    assert.equal(await page.locator('.notes-month').count(), 2);
    assert.deepEqual(await page.locator('.notes-month-count').allTextContents(), ['52 张便签', '1 张便签']);
    assert.equal(await page.locator('.notes-month-grid[data-month="2026-01"] .note-card').count(), 52);
    assert.equal(await page.locator('.notes-month-grid[data-month="2025-12"] .note-card').count(), 1);
    console.log('PASS month directory loads and jumps to an older month without duplicate sections');
  } finally {
    await browser.close();
    await cleanup();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
