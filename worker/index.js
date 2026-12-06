import { D1Repository } from './repository-d1.js';
import { HttpError, assertSameOrigin, json, readJson, requireMethod } from './http.js';
import { hasVisitCookie, isDevelopment, reactionFingerprint, requestFingerprint, requireAdmin, verifyTurnstile, visitCookie } from './security.js';
import { readMessageStatus, readPagination, validateMessage, validateNote } from './validation.js';

async function handleApi(request, env, ctx, url) {
  const repository = new D1Repository(env.DB);
  const path = url.pathname;

  if (path === '/api/health') {
    requireMethod(request, 'GET');
    return json({ ok: true });
  }

  if (path === '/api/config') {
    requireMethod(request, 'GET');
    return json({
      turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
      turnstileRequired: !isDevelopment(env),
    });
  }

  if (path === '/api/stats') {
    requireMethod(request, 'GET');
    return json(await repository.getStats());
  }

  if (path === '/api/messages' && request.method === 'GET') {
    const pagination = readPagination(url);
    return json(await repository.listPublicMessages(pagination));
  }

  if (path === '/api/notes/months') {
    requireMethod(request, 'GET');
    return json({ months: await repository.listNoteMonths() });
  }

  if (path === '/api/notes') {
    requireMethod(request, 'GET');
    const pagination = readPagination(url, { defaultLimit: 50, maxLimit: 100 });
    const token = request.headers.get('X-Visitor-Token') || '';
    const visitorHash = token ? await reactionFingerprint(token, env.IP_HASH_SALT) : '';
    return json(await repository.listNotes({ ...pagination, visitorHash }));
  }

  const likeRoute = path.match(/^\/api\/notes\/([0-9a-fA-F-]{36})\/like$/);
  if (likeRoute && ['POST', 'DELETE'].includes(request.method)) {
    assertSameOrigin(request);
    const payload = await readJson(request);
    const visitorHash = await reactionFingerprint(payload.visitorToken, env.IP_HASH_SALT);
    const result = request.method === 'POST'
      ? await repository.likeNote(likeRoute[1], visitorHash, new Date().toISOString())
      : await repository.unlikeNote(likeRoute[1], visitorHash);
    if (!result) throw new HttpError(404, '这条碎碎念不存在或已被删除。');
    return json(result);
  }
  if (likeRoute) throw new HttpError(405, '请求方法不支持。');

  if (path === '/api/messages' && request.method === 'POST') {
    assertSameOrigin(request);
    const payload = await readJson(request);
    const { nickname, content } = validateMessage(payload);
    await verifyTurnstile(payload.turnstileToken, request, env);
    const fingerprint = await requestFingerprint(request, env.IP_HASH_SALT);
    const now = new Date().toISOString();
    const result = await repository.createMessage({ nickname, content, fingerprint, now });
    if (result.rateLimited) {
      throw new HttpError(429, '提交有点频繁，请一分钟后再试。', { 'Retry-After': '60' });
    }
    if (Math.random() < 0.05) {
      const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
      ctx.waitUntil(repository.purgeSubmissionLimits(weekAgo));
    }
    return json({
      id: result.message.id,
      status: result.message.status,
      message: '留言已收到，审核通过后就会公开显示。',
    }, 202);
  }

  if (path === '/api/admin/messages') {
    requireMethod(request, 'GET');
    await requireAdmin(request, env);
    const status = readMessageStatus(url.searchParams.get('status'), { optional: true });
    const pagination = readPagination(url, { defaultLimit: 50, maxLimit: 100 });
    return json(await repository.listAdminMessages({ status, ...pagination }));
  }

  const messageRoute = path.match(/^\/api\/admin\/messages\/([0-9a-fA-F-]{36})$/);
  if (messageRoute && request.method === 'PATCH') {
    assertSameOrigin(request);
    await requireAdmin(request, env);
    const payload = await readJson(request);
    const status = readMessageStatus(payload.status);
    const updated = await repository.setMessageStatus(messageRoute[1], status, new Date().toISOString());
    if (!updated) throw new HttpError(404, '留言不存在或已被删除。');
    return json({ ok: true, status });
  }

  if (messageRoute && request.method === 'DELETE') {
    assertSameOrigin(request);
    await requireAdmin(request, env);
    const deleted = await repository.deleteMessage(messageRoute[1]);
    if (!deleted) throw new HttpError(404, '留言不存在或已被删除。');
    return json({ ok: true });
  }

  if (path === '/api/admin/notes') {
    requireMethod(request, 'POST');
    assertSameOrigin(request);
    await requireAdmin(request, env);
    const payload = validateNote(await readJson(request));
    const item = await repository.createNote({ ...payload, now: new Date().toISOString() });
    return json({ note: item }, 201);
  }

  const noteRoute = path.match(/^\/api\/admin\/notes\/([0-9a-fA-F-]{36})$/);
  if (noteRoute && request.method === 'PATCH') {
    assertSameOrigin(request);
    await requireAdmin(request, env);
    const payload = validateNote(await readJson(request));
    const updated = await repository.updateNote(noteRoute[1], { ...payload, now: new Date().toISOString() });
    if (!updated) throw new HttpError(404, '这条碎碎念不存在或已被删除。');
    return json({ ok: true });
  }

  if (noteRoute && request.method === 'DELETE') {
    assertSameOrigin(request);
    await requireAdmin(request, env);
    const deleted = await repository.deleteNote(noteRoute[1]);
    if (!deleted) throw new HttpError(404, '这条碎碎念不存在或已被删除。');
    return json({ ok: true });
  }

  if (path === '/api/admin/export') {
    requireMethod(request, 'GET');
    await requireAdmin(request, env);
    const data = await repository.exportData();
    const date = data.exportedAt.slice(0, 10);
    return json(data, 200, {
      'Content-Disposition': `attachment; filename="bluemaiding-blog-${date}.json"`,
    });
  }

  if (path === '/api/messages' || messageRoute || noteRoute) {
    throw new HttpError(405, '请求方法不支持。');
  }
  throw new HttpError(404, '接口不存在。');
}

function shouldCountVisit(request, url, response) {
  if (!['GET', 'HEAD'].includes(request.method) || !response.ok) return false;
  if (url.pathname === '/admin.html' || url.pathname.startsWith('/publisher')) return false;
  return (response.headers.get('Content-Type') || '').includes('text/html');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/')) {
        return await handleApi(request, env, ctx, url);
      }
      if (!['GET', 'HEAD'].includes(request.method)) {
        throw new HttpError(405, '请求方法不支持。');
      }
      const response = await env.ASSETS.fetch(request);
      if (!shouldCountVisit(request, url, response) || hasVisitCookie(request)) return response;
      const now = new Date().toISOString();
      ctx.waitUntil(new D1Repository(env.DB).recordVisit(now).catch(error => {
        console.error('Visit counter update failed:', error.message);
      }));
      const headers = new Headers(response.headers);
      headers.append('Set-Cookie', visitCookie(url));
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } catch (error) {
      const status = Number(error.status) || 500;
      if (status >= 500) console.error('Request failed:', url.pathname, error);
      return json(
        { error: status >= 500 ? '服务暂时不可用，请稍后重试。' : error.message },
        status,
        error.headers || {},
      );
    }
  },
};
