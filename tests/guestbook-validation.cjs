const { before, test } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

let validation;
before(async () => {
  validation = await import(pathToFileURL(path.join(__dirname, '../worker/validation.js')).href);
});

test('anonymous nickname and prose are normalized', () => {
  const result = validation.validateMessage({ nickname: '  ', content: '  你好，博客！\r\n第二行  ' });
  assert.deepEqual(result, { nickname: '', content: '你好，博客！\n第二行' });
});

test('message limits count Unicode characters rather than UTF-16 units', () => {
  const nickname = '🌿'.repeat(30);
  const content = '好'.repeat(500);
  assert.equal(validation.validateMessage({ nickname, content }).content.length, 500);
  assert.throws(() => validation.validateMessage({ nickname: nickname + 'a', content }), /昵称最多/);
  assert.throws(() => validation.validateMessage({ nickname: '', content: content + 'a' }), /留言最多/);
});

test('blank messages, control characters and malformed payloads are rejected', () => {
  assert.throws(() => validation.validateMessage({ content: '   ' }), /不能为空/);
  assert.throws(() => validation.validateMessage({ content: 'bad\u0000text' }), /控制字符/);
  assert.throws(() => validation.validateMessage(null), /格式不正确/);
});

test('notes require real dates, times, moods and bounded plain text', () => {
  const note = validation.validateNote({
    content: '  今天也值得记录。  ', mood: ' 平静 ', notedOn: '2026-12-05', notedTime: '18:30',
  });
  assert.deepEqual(note, { content: '今天也值得记录。', mood: '平静', notedOn: '2026-12-05', notedTime: '18:30' });
  assert.throws(() => validation.validateNote({ content: '', mood: '平静', notedOn: '2026-12-05', notedTime: '18:30' }), /不能为空/);
  assert.throws(() => validation.validateNote({ content: 'test', mood: '', notedOn: '2026-12-05', notedTime: '18:30' }), /心情/);
  assert.throws(() => validation.validateNote({ content: 'test', mood: '平静', notedOn: '2026-02-30', notedTime: '18:30' }), /有效日期/);
  assert.throws(() => validation.validateNote({ content: 'test', mood: '平静', notedOn: 'not-a-date', notedTime: '18:30' }), /YYYY-MM-DD/);
  assert.throws(() => validation.validateNote({ content: 'test', mood: '平静', notedOn: '2026-12-05', notedTime: '25:00' }), /HH:MM/);
  assert.throws(() => validation.validateNote({ content: 'test', mood: '太'.repeat(13), notedOn: '2026-12-05', notedTime: '18:30' }), /心情最多/);
});

test('pagination is bounded and statuses are explicit', () => {
  const url = new URL('https://example.test/api/messages?limit=20&offset=40');
  assert.deepEqual(validation.readPagination(url), { limit: 20, offset: 40 });
  assert.throws(() => validation.readPagination(new URL('https://example.test/?limit=0')), /每页数量/);
  assert.throws(() => validation.readPagination(new URL('https://example.test/?offset=-1')), /分页位置/);
  assert.equal(validation.readMessageStatus('approved'), 'approved');
  assert.equal(validation.readMessageStatus(null, { optional: true }), null);
  assert.throws(() => validation.readMessageStatus('public'), /状态不正确/);
});
