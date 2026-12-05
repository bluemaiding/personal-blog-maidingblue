export class HttpError extends Error {
  constructor(status, message, headers = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.headers = headers;
  }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

export async function readJson(request) {
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > 20000) throw new HttpError(413, '请求内容过大。');
  const type = request.headers.get('Content-Type') || '';
  if (!type.toLowerCase().includes('application/json')) {
    throw new HttpError(415, '请使用 JSON 格式提交。');
  }
  const raw = await request.text();
  if (raw.length > 20000) throw new HttpError(413, '请求内容过大。');
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'JSON 格式不正确。');
  }
}

export function assertSameOrigin(request) {
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  if (fetchSite === 'cross-site') throw new HttpError(403, '不接受跨站请求。');
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) {
    throw new HttpError(403, '请求来源不正确。');
  }
}

export function requireMethod(request, expected) {
  if (request.method !== expected) {
    throw new HttpError(405, '请求方法不支持。', { Allow: expected });
  }
}
