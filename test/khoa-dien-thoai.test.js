const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const https = require('https');
const path = require('path');
const { makeCertificate, certificateFor } = require('../lib/certificate');
const { createRemote } = require('../lib/remote');
const DAY = 24 * 60 * 60 * 1000;

test('khóa https tự tạo: đúng địa chỉ, đúng hạn, tự ký', () => {
  const c = makeCertificate({ ips: ['192.168.1.5', '10.0.0.7'] }), x = new crypto.X509Certificate(c.cert), key = crypto.createPrivateKey(c.key);
  assert.ok(x.checkIP('192.168.1.5')); assert.ok(x.checkIP('10.0.0.7')); assert.equal(x.checkIP('192.168.1.6'), undefined);
  assert.ok(x.verify(crypto.createPublicKey(key))); assert.ok(x.checkPrivateKey(key)); assert.equal(x.ca, false);
  const days = (new Date(x.validTo) - new Date(x.validFrom)) / DAY; assert.ok(days > 380 && days < 398, String(days));
});
test('giữ nguyên khóa khi địa chỉ không đổi, làm khóa mới khi sắp hết hạn hoặc có địa chỉ mới', () => {
  const now = Date.now(), a = certificateFor(null, ['192.168.1.5'], now);
  assert.equal(certificateFor(a, ['192.168.1.5'], now + 300 * DAY), a);
  assert.notEqual(certificateFor(a, ['192.168.1.5'], now + 380 * DAY), a);
  const b = certificateFor(a, ['192.168.1.9'], now); assert.deepEqual(b.ips, ['192.168.1.9', '192.168.1.5']); assert.equal(certificateFor(b, ['192.168.1.5'], now), b);
  assert.ok(certificateFor({ key: 1 }, ['192.168.1.5'], now).cert);
});
test('trang điện thoại chạy được bằng https, nhận đoạn ghi âm và chặn đoạn quá dài', async () => {
  const got = [], r = createRemote({ root: path.join(__dirname, '..'), token: 'ma', snapshot: () => ({}), act: () => {}, search: () => ({ songs: [] }), hear: async (d) => { got.push(d.length); return { text: 'diễm xưa', other: '' }; } });
  const { key, cert } = makeCertificate({ ips: ['127.0.0.1'] }), port = await r.listenSecure(0, { key, cert }, '127.0.0.1');
  const call = (at, { code = 'ma', body } = {}) => new Promise((ok, no) => { const q = https.request({ host: '127.0.0.1', port, path: at, ca: cert, method: body ? 'POST' : 'GET', headers: { 'X-Kara': code } }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode, text: t })); }); q.on('error', no); q.end(body); });
  assert.equal((await call('/')).status, 200);
  assert.deepEqual(JSON.parse((await call('/api/hear', { body: Buffer.alloc(5000) })).text), { text: 'diễm xưa', other: '' });
  assert.equal((await call('/api/hear', { body: Buffer.alloc(100), code: 'sai' })).status, 403);
  await assert.rejects(call('/api/hear', { body: Buffer.alloc(3e6) }));
  assert.deepEqual(got, [5000]); r.close();
});
