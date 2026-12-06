export const MESSAGE_LIMITS = Object.freeze({ nickname: 30, content: 500 });
export const NOTE_LIMITS = Object.freeze({ content: 500, mood: 12 });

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

export function validateNote(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new InputError('请求内容格式不正确。');
  }
  const content = text(payload.content);
  const mood = text(payload.mood);
  const notedOn = text(payload.notedOn);
  const notedTime = text(payload.notedTime);
  if (!content) throw new InputError('碎碎念内容不能为空。');
  if (length(content) > NOTE_LIMITS.content) {
    throw new InputError(`碎碎念最多 ${NOTE_LIMITS.content} 个字符。`);
  }
  if (!mood) throw new InputError('请填写当时的心情。');
  if (length(mood) > NOTE_LIMITS.mood) {
    throw new InputError(`心情最多 ${NOTE_LIMITS.mood} 个字符。`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(notedOn)) {
    throw new InputError('日期格式应为 YYYY-MM-DD。');
  }
  const date = new Date(`${notedOn}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== notedOn) {
    throw new InputError('请选择有效日期。');
  }
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(notedTime)) {
    throw new InputError('时间格式应为 HH:MM。');
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(content + mood)) {
    throw new InputError('碎碎念包含不支持的控制字符。');
  }
  return { content, mood, notedOn, notedTime };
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
