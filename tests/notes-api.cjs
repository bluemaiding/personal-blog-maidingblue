const assert = require('node:assert/strict');
const base = process.env.BLOG_URL || 'http://127.0.0.1:3000';
const adminToken = process.env.TEST_ADMIN_TOKEN || 'local-only-admin';
const marker = `NOTE 测试 ${Date.now()} <img src=x onerror="window.__noteUnsafe=true">`;
let id;

async function call(path, { method = 'GET', body, admin = false } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    headers.Origin = base;
  }
  if (admin) headers.Authorization = `Bearer ${adminToken}`;
  const response = await fetch(base + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  return { response, data };
}

async function findNote() {
  for (let offset = 0; ; ) {
    const { data } = await call(`/api/notes?limit=100&offset=${offset}`);
    const found = data.notes.find(note => note.id === id || note.content.includes(marker));
    if (found) return found;
    if (!data.hasMore) return null;
    offset += data.notes.length;
  }
}

async function cleanup() {
  for (let offset = 0; ; ) {
    const { data } = await call(`/api/notes?limit=100&offset=${offset}`);
    for (const note of data.notes.filter(item => item.content.includes('NOTE 测试 '))) {
      await call(`/api/admin/notes/${note.id}`, { method: 'DELETE', body: {}, admin: true });
    }
    if (!data.hasMore) break;
    offset += data.notes.length;
  }
}

(async () => {
  await cleanup();
  try {
    const payload = { content: marker, mood: '若有所思', notedOn: '2026-12-05', notedTime: '18:30' };
    const unauthorized = await call('/api/admin/notes', { method: 'POST', body: payload });
    assert.equal(unauthorized.response.status, 401);
    const invalid = await call('/api/admin/notes', {
      method: 'POST', body: { ...payload, notedOn: '2026-02-30' }, admin: true,
    });
    assert.equal(invalid.response.status, 400);
    console.log('PASS note authentication and date validation');

    const created = await call('/api/admin/notes', { method: 'POST', body: payload, admin: true });
    assert.equal(created.response.status, 201);
    id = created.data.note.id;
    assert.equal((await findNote()).content, marker);
    console.log('PASS note creation is immediately public with exact plain text');

    const updated = await call(`/api/admin/notes/${id}`, {
      method: 'PATCH',
      body: { content: `${marker} 已修改`, mood: '平静', notedOn: '2026-01-02', notedTime: '07:45' },
      admin: true,
    });
    assert.equal(updated.response.status, 200);
    const found = await findNote();
    assert.equal(found.mood, '平静');
    assert.equal(found.notedOn, '2026-01-02');
    assert.equal(found.notedTime, '07:45');
    assert.match(found.content, /已修改/);
    console.log('PASS note editing updates date, mood and content');

    const exported = await call('/api/admin/export', { admin: true });
    assert.equal(exported.response.status, 200);
    assert(exported.data.notes.some(note => note.id === id));
    assert.equal(exported.data.version, 2);
    console.log('PASS portable export includes notes');

    const removed = await call(`/api/admin/notes/${id}`, { method: 'DELETE', body: {}, admin: true });
    assert.equal(removed.response.status, 200);
    id = null;
    assert.equal(await findNote(), null);
    console.log('PASS note deletion removes the public card');
  } finally {
    await cleanup();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
