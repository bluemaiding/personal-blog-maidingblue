const assert = require('node:assert/strict');

const bases = (process.env.PRODUCTION_BLOG_URLS || [
  'https://blog.bluemaiding.workers.dev',
  'https://website-latest.bluemaiding.workers.dev',
].join(',')).split(',').map(value => value.trim().replace(/\/$/, ''));

async function getJson(base, path) {
  const response = await fetch(base + path);
  const data = await response.json();
  return { response, data };
}

(async () => {
  for (const base of bases) {
    const health = await getJson(base, '/api/health');
    assert.equal(health.response.status, 200);
    assert.equal(health.data.ok, true);

    const config = await getJson(base, '/api/config');
    assert.equal(config.response.status, 200);
    assert.equal(config.data.turnstileRequired, true);
    assert.match(config.data.turnstileSiteKey, /^0x/);

    const before = await getJson(base, '/api/stats');
    assert.equal(before.response.status, 200);
    assert(Number.isInteger(before.data.totalVisits));
    assert(Number.isInteger(before.data.approvedMessages));

    const messages = await getJson(base, '/api/messages?limit=20&offset=0');
    assert.equal(messages.response.status, 200);
    assert(Array.isArray(messages.data.messages));

    const notes = await getJson(base, '/api/notes?limit=50&offset=0');
    assert.equal(notes.response.status, 200);
    assert(Array.isArray(notes.data.notes));
    const monthDirectory = await getJson(base, '/api/notes/months');
    assert.equal(monthDirectory.response.status, 200);
    assert(Array.isArray(monthDirectory.data.months));
    const unauthorizedNote = await fetch(base + '/api/admin/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ content: 'Never stored.', mood: 'test', notedOn: '2026-12-05', notedTime: '18:30' }),
    });
    assert.equal(unauthorizedNote.status, 401);

    const admin = await getJson(base, '/api/admin/messages?status=pending');
    assert.equal(admin.response.status, 401);

    const noToken = await fetch(base + '/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ nickname: '', content: 'Production smoke check; never stored.', turnstileToken: '' }),
    });
    assert.equal(noToken.status, 400);
    assert.match((await noToken.json()).error, /人机验证/);

    for (const path of ['/wrangler.jsonc', '/.dev.vars', '/scripts/configure-production-secrets.ps1', '/scripts/notes_gui.py', '/写碎碎念.cmd', '/worker/index.js']) {
      const response = await fetch(base + path);
      assert.equal(response.status, 404, `${path} must not be public`);
    }

    const page = await fetch(base + '/', { headers: { Accept: 'text/html' } });
    assert.equal(page.status, 200);
    assert.match(page.headers.get('set-cookie') || '', /mb_visit=1/);
    await page.text();
    let incremented = false;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const stats = await getJson(base, '/api/stats');
      if (stats.data.totalVisits > before.data.totalVisits) {
        incremented = true;
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.equal(incremented, true);

    const repeat = await fetch(base + '/about.html', {
      headers: { Accept: 'text/html', Cookie: 'mb_visit=1' },
    });
    assert.equal(repeat.status, 200);
    assert.doesNotMatch(repeat.headers.get('set-cookie') || '', /mb_visit=1/);
    await repeat.text();
    console.log(`PASS ${base}: health, stats, messages, notes, auth, Turnstile, private assets and visit cookie`);
  }
  console.log('All production smoke checks passed without creating a message.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
