const assert = require('node:assert/strict');

const base = process.env.BLOG_URL || 'http://127.0.0.1:3000';
const adminToken = process.env.TEST_ADMIN_TOKEN || 'local-only-admin';
const marker = `API 测试 ${Date.now()} <script>window.__unsafe=true</script>`;
const created = [];

async function call(path, { method = 'GET', body, admin = false, agent = 'guestbook-api-test' } = {}) {
  const headers = { 'User-Agent': agent };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    headers.Origin = base;
  }
  if (admin) headers.Authorization = `Bearer ${adminToken}`;
  const response = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  return { response, data };
}

async function findPublic(id) {
  for (let offset = 0; ; ) {
    const { response, data } = await call(`/api/messages?limit=50&offset=${offset}`);
    assert.equal(response.status, 200);
    if (data.messages.some(message => message.id === id)) return true;
    if (!data.hasMore) return false;
    offset += data.messages.length;
  }
}

async function remove(id) {
  if (!id) return;
  await call(`/api/admin/messages/${id}`, { method: 'DELETE', body: {}, admin: true });
}

(async () => {
  let id;
  try {
    const health = await call('/api/health');
    assert.equal(health.response.status, 200);
    assert.equal(health.data.ok, true);

    const beforeStats = await call('/api/stats');
    assert.equal(beforeStats.response.status, 200);
    const page = await fetch(base + '/', { headers: { Accept: 'text/html' } });
    assert.equal(page.status, 200);
    assert.match(page.headers.get('set-cookie') || '', /mb_visit=1/);
    await page.text();
    let counted = false;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const stats = await call('/api/stats');
      if (stats.data.totalVisits > beforeStats.data.totalVisits) {
        counted = true;
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(counted, true, 'HTML visit should increment the public counter');
    const countAfterVisit = (await call('/api/stats')).data.totalVisits;
    const repeatPage = await fetch(base + '/about.html', {
      headers: { Accept: 'text/html', Cookie: 'mb_visit=1' },
    });
    await repeatPage.text();
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal((await call('/api/stats')).data.totalVisits, countAfterVisit);
    console.log('PASS server-side visit counting and thirty-minute repeat suppression');

    const privateSource = await fetch(base + '/worker/index.js');
    assert.equal(privateSource.status, 404);
    console.log('PASS worker source is excluded from public assets');

    const invalid = await call('/api/messages', {
      method: 'POST',
      body: { nickname: '', content: ' ', turnstileToken: 'local-development' },
    });
    assert.equal(invalid.response.status, 400);
    console.log('PASS invalid message rejection');

    const submitted = await call('/api/messages', {
      method: 'POST',
      body: { nickname: '', content: marker, turnstileToken: 'local-development' },
    });
    assert.equal(submitted.response.status, 202);
    assert.equal(submitted.data.status, 'pending');
    id = submitted.data.id;
    created.push(id);
    assert.equal(await findPublic(id), false);
    console.log('PASS new message is pending and not public');

    const limited = await call('/api/messages', {
      method: 'POST',
      body: { nickname: '限流测试', content: marker + ' again', turnstileToken: 'local-development' },
    });
    assert.equal(limited.response.status, 429);
    console.log('PASS submission rate limiting');

    const unauthorized = await call('/api/admin/messages?status=pending');
    assert.equal(unauthorized.response.status, 401);
    console.log('PASS admin authentication');

    const pending = await call('/api/admin/messages?status=pending&limit=100', { admin: true });
    assert.equal(pending.response.status, 200);
    assert(pending.data.messages.some(message => message.id === id && message.content === marker));

    const approved = await call(`/api/admin/messages/${id}`, {
      method: 'PATCH', body: { status: 'approved' }, admin: true,
    });
    assert.equal(approved.response.status, 200);
    assert.equal(await findPublic(id), true);
    console.log('PASS approval publishes the exact plain-text message');

    const exported = await call('/api/admin/export', { admin: true });
    assert.equal(exported.response.status, 200);
    assert(exported.data.messages.some(message => message.id === id));
    assert.equal(Object.hasOwn(exported.data, 'submission_limits'), false);
    console.log('PASS portable JSON export without rate-limit fingerprints');

    const rejected = await call(`/api/admin/messages/${id}`, {
      method: 'PATCH', body: { status: 'rejected' }, admin: true,
    });
    assert.equal(rejected.response.status, 200);
    assert.equal(await findPublic(id), false);
    console.log('PASS rejection removes a message from the public wall');

    await remove(id);
    created.pop();
    id = null;
    console.log('PASS admin deletion');
    console.log('All guestbook API integration checks passed.');
  } finally {
    for (const createdId of created) await remove(createdId);
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
