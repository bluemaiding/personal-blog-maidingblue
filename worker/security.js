import { HttpError } from './http.js';

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export function isDevelopment(env) {
  return env.ENVIRONMENT === 'development';
}

export async function requestFingerprint(request, secret) {
  if (!secret) throw new HttpError(503, '留言防刷配置尚未完成。');
  const ip = request.headers.get('CF-Connecting-IP') || 'local-development';
  const agent = (request.headers.get('User-Agent') || '').slice(0, 250);
  return sha256(`${secret}\n${ip}\n${agent}`);
}

export async function reactionFingerprint(token, secret) {
  const value = String(token || '');
  if (!/^[a-zA-Z0-9-]{20,80}$/.test(value)) throw new HttpError(400, '访客标识格式不正确。');
  if (!secret) throw new HttpError(503, '点赞功能尚未完成配置。');
  return sha256(`note-reaction\n${secret}\n${value}`);
}

export async function verifyTurnstile(token, request, env) {
  if (isDevelopment(env)) {
    if (!token) throw new HttpError(400, '请完成人机验证。');
    return;
  }
  if (!env.TURNSTILE_SECRET_KEY) throw new HttpError(503, '留言人机验证尚未配置。');
  if (!token) throw new HttpError(400, '请完成人机验证。');
  let response;
  try {
    response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token }),
    });
  } catch {
    throw new HttpError(502, '人机验证服务暂时不可用，请稍后重试。');
  }
  const result = await response.json().catch(() => ({}));
  const hostname = new URL(request.url).hostname;
  if (!response.ok || !result.success || (result.hostname && result.hostname !== hostname)) {
    throw new HttpError(403, '人机验证未通过，请重试。');
  }
}

export async function requireAdmin(request, env) {
  if (!env.ADMIN_TOKEN) throw new HttpError(503, '管理功能尚未配置。');
  const authorization = request.headers.get('Authorization') || '';
  const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  const [left, right] = await Promise.all([sha256(supplied), sha256(env.ADMIN_TOKEN)]);
  let difference = left.length === right.length ? 0 : 1;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  if (!supplied || difference !== 0) throw new HttpError(401, '管理密码不正确。');
}

export function hasVisitCookie(request) {
  return /(?:^|;\s*)mb_visit=1(?:;|$)/.test(request.headers.get('Cookie') || '');
}

export function visitCookie(url) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `mb_visit=1; Path=/; Max-Age=1800; HttpOnly; SameSite=Lax${secure}`;
}
