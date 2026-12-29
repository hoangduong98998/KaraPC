const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { createRemote } = require('../lib/remote');
const root = path.join(__dirname, '..');

test('File biểu tượng có đủ cỡ cho Windows', () => {
  const ico = fs.readFileSync(path.join(root, 'ui/logo.ico')), sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + 16 * i] || 256);
  assert.deepEqual(sizes, [16, 20, 24, 32, 40, 48, 64, 128, 256]);
  const last = 6 + 16 * (sizes.length - 1);
  assert.equal(ico.readUInt32LE(last + 8) + ico.readUInt32LE(last + 12), ico.length);
});

test('Trang điện thoại lấy được logo', async () => {
  const remote = createRemote({ root, token: 'x', snapshot: () => ({}), act: () => {}, search: () => [] }), port = await remote.listen(0, '127.0.0.1');
  const r = await fetch(`http://127.0.0.1:${port}/logo.svg`);
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/svg+xml'); assert.match(await r.text(), /^<svg /);
  remote.close();
});
