export const MESSAGE_LIMITS = Object.freeze({ nickname: 30, content: 500 });

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'InputError';
    this.status = status;
  }
}

function text(value) {
  return String(value ?? '').normalize('NFC').replace(/\r\n?/g, '\n').trim();
}

function length(value) {
  return [...value].length;
}

export function validateMessage(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new InputError('请求内容格式不正确。');
  }
  const nickname = text(payload.nickname);
  const content = text(payload.content);
  if (length(nickname) > MESSAGE_LIMITS.nickname) {
    throw new InputError(`昵称最多 ${MESSAGE_LIMITS.nickname} 个字符。`);
  }
  if (!content) throw new InputError('留言内容不能为空。');
  if (length(content) > MESSAGE_LIMITS.content) {
    throw new InputError(`留言最多 ${MESSAGE_LIMITS.content} 个字符。`);
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(nickname + content)) {
    throw new InputError('留言包含不支持的控制字符。');
  }
  return { nickname, content };
}

export function readPagination(url, { defaultLimit = 20, maxLimit = 50 } = {}) {
  const rawLimit = url.searchParams.get('limit');
  const rawOffset = url.searchParams.get('offset');
  const limit = rawLimit === null ? defaultLimit : Number(rawLimit);
  const offset = rawOffset === null ? 0 : Number(rawOffset);
  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) {
    throw new InputError(`每页数量必须是 1–${maxLimit} 的整数。`);
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new InputError('分页位置必须是非负整数。');
  }
  return { limit, offset };
}

export function readMessageStatus(value, { optional = false } = {}) {
  if (optional && (value === null || value === '')) return null;
  if (!['pending', 'approved', 'rejected'].includes(value)) {
    throw new InputError('留言状态不正确。');
  }
  return value;
}
