const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const base = process.env.BLOG_URL || 'http://127.0.0.1:3000';
const token = process.env.TEST_ADMIN_TOKEN || 'local-only-admin';
const fixtures = [
  { content: 'ORDER 测试 C', notedOn: '2026-01-01', notedTime: '23:00' },
  { content: 'ORDER 测试 A', notedOn: '2025-12-31', notedTime: '23:59' },
  { content: 'ORDER 测试 B', notedOn: '2026-01-01', notedTime: '01:00' },
];
const created = [];
async function cleanup() {
  const data = await fetch(`${base}/api/notes?limit=100&offset=0`).then(r => r.json());
  await Promise.all(data.notes.filter(note => note.content.startsWith('ORDER 测试 ')).map(note =>
    fetch(`${base}/api/admin/notes/${note.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}`, Origin: base } }),
  ));
}
(async () => {
  await cleanup();
  try {
    for (const fixture of fixtures) {
      const response = await fetch(`${base}/api/admin/notes`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, Origin: base, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fixture, mood: '' }),
      });
      const data = await response.json();
      assert.equal(response.status, 201, JSON.stringify(data));
      created.push(data.note.id);
    }
    const api = await fetch(`${base}/api/notes?limit=100&offset=0`).then(r => r.json());
    const apiOrder = api.notes.filter(note => note.content.startsWith('ORDER 测试 ')).map(note => note.content);
    assert.deepEqual(apiOrder, ['ORDER 测试 C', 'ORDER 测试 B', 'ORDER 测试 A']);
    console.log('PASS API sorts date desc, then time desc, independently of creation order');

    const browser = await chromium.launch({ headless: true, channel: 'chrome' });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
      await page.goto(`${base}/notes.html`, { waitUntil: 'domcontentloaded' });
      await page.locator('.note-card', { hasText: 'ORDER 测试 A' }).waitFor();
      const cards = page.locator('.note-card').filter({ hasText: 'ORDER 测试 ' });
      assert.deepEqual((await cards.allTextContents()).map(text => text.match(/ORDER 测试 [CBA]/)[0]), [
        'ORDER 测试 C', 'ORDER 测试 B', 'ORDER 测试 A',
      ]);
      assert.deepEqual(await page.locator('.notes-month-header h2').allTextContents(), ['2026 年 1 月', '2025 年 12 月']);
      assert.deepEqual(await page.locator('.notes-month-count').allTextContents(), ['2 张便签', '1 张便签']);
      assert.equal(await page.locator('.notes-month').count(), 2);
      const boxes = await Promise.all(['C', 'B', 'A'].map(letter => page.locator('.note-card', { hasText: `ORDER 测试 ${letter}` }).boundingBox()));
      assert(Math.abs(boxes[0].y - boxes[1].y) < 3);
      assert(boxes[0].x < boxes[1].x);
      assert(boxes[2].y > boxes[0].y);
      await page.setViewportSize({ width: 400, height: 850 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      console.log('PASS grid reads newest across the top row, then older below; mobile remains ordered');
    } finally {
      await browser.close();
    }
  } finally {
    await cleanup();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
