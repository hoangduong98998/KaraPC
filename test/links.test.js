const test = require('node:test');
const assert = require('node:assert');
const { parseLink } = require('../lib/links');
const id = 'M7lc1UVf-VE';
test('nhận mọi dạng link YouTube', () => {
  for (const l of [id, `https://www.youtube.com/watch?v=${id}&list=RD1&index=2`, `youtu.be/${id}?si=abc`, `https://m.youtube.com/watch?v=${id}`,
    `https://music.youtube.com/watch?v=${id}`, `https://www.youtube.com/shorts/${id}`, `https://www.youtube.com/live/${id}?t=3`, `  https://youtube.com/embed/${id} `])
    assert.deepStrictEqual(parseLink(l), { type: 'youtube', id }, l);
});
test('nhận link file, link trang khác và từ chối link lạ', () => {
  assert.strictEqual(parseLink('https://example.com/a/b.mp4?x=1').type, 'file');
  // Trang khác chỉ nhận khi có đủ https://, và trang giả YouTube không được coi là YouTube.
  for (const l of ['https://example.com/', 'https://vimeo.com/76979871', 'https://youtube.com.evil.com/watch?v=' + id])
    assert.strictEqual(parseLink(l).type, 'web', l);
  for (const l of ['', 'abc', 'https://www.youtube.com/@kenh', 'file:///C:/a.mp4', 'javascript:alert(1)', 'T.N.T', 'https://localhost/a'])
    assert.strictEqual(parseLink(l).type, 'error', l);
});
