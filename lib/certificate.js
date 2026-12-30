// Tự tạo khóa https cho trang điện thoại. Trình duyệt chỉ mở micro cho trang https, mà trang này chạy trong Wi-Fi nhà nên không xin được khóa của bên cấp chính thức.
// Khóa nằm trên máy này và chỉ dùng cho địa chỉ của máy trong mạng nhà. Điện thoại sẽ cảnh báo ở lần đầu.
const crypto = require('crypto');
const net = require('net');
const DAY = 24 * 60 * 60 * 1000, DAYS = 390; // iPhone không nhận khóa dài hơn 398 ngày

// Từng mẩu của chứng chỉ X.509, viết theo kiểu DER: mã loại, độ dài, nội dung.
const der = (tag, ...parts) => { const body = Buffer.concat(parts), n = body.length; return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), body]); };
const seq = (...p) => der(0x30, ...p), bits = (b) => der(0x03, Buffer.from([0]), b), octets = (b) => der(0x04, b), yes = der(0x01, Buffer.from([255]));
const oid = (text) => { const [a, b, ...rest] = text.split('.').map(Number); return der(0x06, Buffer.from([a * 40 + b, ...rest.flatMap((n) => { const out = [n & 127]; while (n >>= 7) out.unshift((n & 127) | 128); return out; })])); };
const time = (ms) => der(0x17, Buffer.from(new Date(ms).toISOString().replace(/^\d\d|[-:T]|\.\d+/g, ''))); // UTCTime: YYMMDDhhmmssZ
const name = (text) => seq(der(0x31, seq(oid('2.5.4.3'), der(0x0c, Buffer.from(text)))));
const extension = (id, value, critical = false) => seq(oid(id), ...(critical ? [yes] : []), octets(value));

function makeCertificate({ ips, now = Date.now() }) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), algorithm = seq(oid('1.2.840.10045.4.3.2')), serial = crypto.randomBytes(16); serial[0] = (serial[0] & 0x7f) | 0x40;
  const alt = seq(der(0x82, Buffer.from('karapc.local')), ...ips.filter((x) => net.isIPv4(x)).map((x) => der(0x87, Buffer.from(x.split('.').map(Number)))));
  const body = seq(
    der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, serial), algorithm, name('KaraPC'), seq(time(now - DAY), time(now + DAYS * DAY)), name('KaraPC'), publicKey.export({ type: 'spki', format: 'der' }),
    der(0xa3, seq(extension('2.5.29.19', seq(), true), extension('2.5.29.15', der(0x03, Buffer.from([7, 0x80])), true), extension('2.5.29.37', seq(oid('1.3.6.1.5.5.7.3.1'))), extension('2.5.29.17', alt))));
  const whole = seq(body, algorithm, bits(crypto.sign('sha256', body, privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: `-----BEGIN CERTIFICATE-----\n${whole.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`, ips: [...ips], until: now + DAYS * DAY };
}
// Giữ khóa cũ càng lâu càng tốt, vì đổi khóa là điện thoại lại cảnh báo. Chỉ làm khóa mới khi sắp hết hạn hoặc máy có địa chỉ mới. Địa chỉ cũ vẫn được ghi vào khóa mới.
function certificateFor(old, ips, now = Date.now()) {
  const good = old && typeof old.key === 'string' && typeof old.cert === 'string' && Array.isArray(old.ips);
  if (good && old.until - now > 14 * DAY && ips.every((x) => old.ips.includes(x))) return old;
  return makeCertificate({ ips: [...new Set([...ips, ...(good ? old.ips : [])])].slice(0, 12), now });
}
module.exports = { makeCertificate, certificateFor };
