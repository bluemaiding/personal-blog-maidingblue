const { before, test } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

let security;
before(async () => {
  security = await import(pathToFileURL(path.join(__dirname, '../worker/security.js')).href);
});

test('development still requires a local verification token', async () => {
  const request = new Request('http://127.0.0.1:3000/api/messages');
  await assert.rejects(security.verifyTurnstile('', request, { ENVIRONMENT: 'development' }), /人机验证/);
  await security.verifyTurnstile('local-development', request, { ENVIRONMENT: 'development' });
});

test('production Turnstile verification checks success and hostname', async () => {
  const originalFetch = globalThis.fetch;
  const request = new Request('https://blog.example.com/api/messages');
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
      assert.equal(options.body.get('response'), 'test-response');
      return new Response(JSON.stringify({ success: true, hostname: 'blog.example.com' }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    };
    await security.verifyTurnstile('test-response', request, {
      ENVIRONMENT: 'production', TURNSTILE_SECRET_KEY: 'test-only-secret',
    });
    globalThis.fetch = async () => new Response(JSON.stringify({ success: true, hostname: 'attacker.example' }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
    await assert.rejects(security.verifyTurnstile('test-response', request, {
      ENVIRONMENT: 'production', TURNSTILE_SECRET_KEY: 'test-only-secret',
    }), /未通过/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('production fails closed when Turnstile is not configured', async () => {
  const request = new Request('https://blog.example.com/api/messages');
  await assert.rejects(security.verifyTurnstile('anything', request, { ENVIRONMENT: 'production' }), error => {
    assert.equal(error.status, 503);
    return true;
  });
});

test('admin bearer tokens are checked without exposing the configured token', async () => {
  const env = { ADMIN_TOKEN: 'test-only-admin' };
  const valid = new Request('https://blog.example.com/api/admin/messages', {
    headers: { Authorization: 'Bearer test-only-admin' },
  });
  const invalid = new Request('https://blog.example.com/api/admin/messages', {
    headers: { Authorization: 'Bearer wrong' },
  });
  await security.requireAdmin(valid, env);
  await assert.rejects(security.requireAdmin(invalid, env), error => {
    assert.equal(error.status, 401);
    return true;
  });
});

test('visit cookies are thirty-minute, HTTP-only and secure on HTTPS', () => {
  const request = new Request('https://blog.example.com/', { headers: { Cookie: 'other=1; mb_visit=1' } });
  assert.equal(security.hasVisitCookie(request), true);
  const cookie = security.visitCookie(new URL('https://blog.example.com/'));
  assert.match(cookie, /Max-Age=1800/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
});
