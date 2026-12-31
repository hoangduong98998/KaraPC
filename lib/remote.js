// Máy chủ cho điện thoại trong mạng nhà. Tách khỏi máy chủ nội bộ, chỉ phục vụ trang điều khiển
// và vài lệnh. Mọi lệnh cần mã phiên nằm trong mã QR.
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tr, dressed } = require('./lang');

const FILES = {
  '/': ['remote.html', 'text/html; charset=utf-8'],
  '/remote.js': ['remote.js', 'text/javascript; charset=utf-8'],
  '/remote.css': ['remote.css', 'text/css; charset=utf-8'],
  '/logo.svg': ['logo.svg', 'image/svg+xml'],
  '/lang.js': ['lang.js', 'text/javascript; charset=utf-8'],
  ...Object.fromEntries(['icons', 'tap', 'singers'].map((n) => [`/${n}.js`, [`${n}.js`, 'text/javascript; charset=utf-8']])),
  '/ending.js': ['../lib/ending.mjs', 'text/javascript; charset=utf-8'],
  '/chu.css': ['chu.css', 'text/css; charset=utf-8'],
  '/ui/vendor/icons.svg': ['vendor/icons.svg', 'image/svg+xml'],
  '/ui/nen.css': ['nen.css', 'text/css; charset=utf-8'],
  ...Object.fromEntries(['den', 'song', 'giay', 'gach', 'khuong', 'mai'].map((n) => [`/ui/nen/${n}.svg`, [`nen/${n}.svg`, 'image/svg+xml']])), '/ui/nen/trong.webp': ['nen/trong.webp', 'image/webp'],
  ...Object.fromEntries(['latin', 'vietnamese'].flatMap((set) => [400, 600, 800].map((w) => [`/vendor/chu-${set}-${w}.woff2`, [`vendor/chu-${set}-${w}.woff2`, 'font/woff2']]))),
};
const HEADERS = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https://i.ytimg.com; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const MAX_PHONES = 40, MAX_SOUND = 1e6;
const newToken = () => crypto.randomBytes(9).toString('base64url');

// guestMode: () => true khi khách chỉ được chọn bài và cổ vũ. Chủ phòng nhập mã PIN một lần, điện thoại giữ một khóa tính từ PIN đó.
function createRemote({ root, token, pin = '', guestMode = () => false, now = Date.now, snapshot, act, search, hear = null, suggest = () => [], library = () => [], shared = () => null, onPhones = () => {} }) {
  const phones = new Set(), headers = { ...HEADERS };
  let searching = 0, listening = 0, wrong = []; // wrong: những lần nhập sai PIN gần đây
  const equal = (x, y) => { const a = Buffer.from(String(x || '')), b = Buffer.from(y); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  const same = (given) => equal(given, token);
  const hostKey = () => crypto.createHmac('sha256', `${token} ${pin}`).update('chu-phong').digest('base64url');
  const isHost = (req) => !guestMode() || (!!pin && equal(req.headers['x-chu'], hostKey()));
  function unlock(given) {
    wrong = wrong.filter((t) => now() - t < 60000);
    if (wrong.length >= 5) throw new Error(tr('Nhập sai nhiều lần. Đợi một phút rồi thử lại.'));
    if (!pin || !equal(given, pin)) { wrong.push(now()); throw new Error(tr('Mã PIN chưa đúng.')); }
    return hostKey();
  }
  const json = (res, code, body) => res.writeHead(code, { ...headers, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));

  const readBody = (req) => new Promise((ok, no) => {
    let size = 0; const parts = [];
    req.on('data', (d) => { size += d.length; if (size > 8192) { no(new Error(tr('Lệnh quá dài.'))); req.destroy(); } else parts.push(d); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch { no(new Error(tr('Lệnh không hợp lệ.'))); } });
    req.on('error', no);
  });

  const readSound = (req) => new Promise((ok, no) => {
    let size = 0; const parts = [];
    req.on('data', (d) => { size += d.length; if (size > MAX_SOUND) { no(new Error(tr('Đoạn ghi âm quá dài.'))); req.destroy(); } else parts.push(d); });
    req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no);
  });

  let secure = null; // máy chủ https, chỉ để điện thoại được dùng micro
  const answer = async (req, res) => {
    const url = new URL(req.url, 'http://dien-thoai');
    if (req.method === 'GET' && FILES[url.pathname]) {
      const [name, type] = FILES[url.pathname], file = path.join(root, 'ui', name);
      return res.writeHead(200, { ...headers, 'Content-Type': type }).end(dressed(file) ?? fs.readFileSync(file));
    }
    // Bản thu đã lưu, mở bằng mã QR riêng. Mã dài và ngẫu nhiên nên không cần mã phiên.
    if (req.method === 'GET' && url.pathname.startsWith('/thu/')) {
      const file = shared(url.pathname.slice(5)); let size;
      try { size = fs.statSync(file).size; } catch { return res.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' }).end(tr('Không còn bản thu này.')); }
      res.writeHead(200, { ...headers, 'Content-Type': 'audio/mp4', 'Content-Length': size, 'Content-Disposition': `attachment; filename="karaoke.m4a"; filename*=UTF-8''${encodeURIComponent(path.basename(file))}` });
      return fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    }
    if (!url.pathname.startsWith('/api/')) return res.writeHead(404, headers).end();
    if (!same(req.headers['x-kara'] || url.searchParams.get('k'))) return json(res, 403, { error: tr('Mã đã đổi. Hãy quét lại mã QR trên màn hình.') });

    if (req.method === 'GET' && url.pathname === '/api/events') {
      if (phones.size >= MAX_PHONES) return json(res, 503, { error: tr('Đã có quá nhiều điện thoại kết nối.') });
      res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write(`retry: 2000\ndata: ${JSON.stringify(snapshot())}\n\n`);
      phones.add(res);
      onPhones(phones.size);
      res.on('close', () => { phones.delete(res); onPhones(phones.size); });
      return;
    }
    // Chỉ nhận JSON kèm mã trong header, nên trang web lạ mở trên điện thoại không gửi lệnh thay được.
    if (req.method !== 'POST' || !same(req.headers['x-kara'])) return json(res, 405, { error: tr('Không hỗ trợ.') });
    try {
      if (url.pathname === '/api/hear') {
        if (!hear) return json(res, 404, { error: tr('Không có lệnh này.') });
        if (listening >= 3) return json(res, 429, { error: tr('Nhiều người đang tìm cùng lúc, thử lại sau vài giây.') });
        listening++;
        try { return json(res, 200, await hear(await readSound(req))); } finally { listening--; }
      }
      const body = await readBody(req);
      if (url.pathname === '/api/search') {
        if (searching >= 3) return json(res, 429, { error: tr('Nhiều người đang tìm cùng lúc, thử lại sau vài giây.') });
        searching++;
        try { return json(res, 200, await search(body.q, body.kind, body.page)); } finally { searching--; }
      }
      if (url.pathname === '/api/suggest') return json(res, 200, { list: await suggest(body.q) });
      if (url.pathname === '/api/library') return json(res, 200, { songs: await library(body.kind, body.text) });
      if (url.pathname === '/api/host') return json(res, 200, body.pin === undefined ? { host: isHost(req) } : { host: true, key: unlock(String(body.pin).trim()) });
      if (url.pathname === '/api/act') return json(res, 200, { ok: true, ...(await act(body, { phone: String(req.headers['x-may'] || '').slice(0, 24), host: isHost(req) })) });
      json(res, 404, { error: tr('Không có lệnh này.') });
    } catch (e) { if (!res.headersSent) json(res, 400, { error: e.message }); }
  };
  const server = http.createServer(answer);
  const listen = (server, preferred, host) => new Promise((resolve, reject) => {
    const done = () => resolve(server.address().port);
    server.once('error', (e) => { if (e.code !== 'EADDRINUSE') return reject(e); server.listen(0, host, done); });
    server.listen(preferred, host, done);
  });

  // Giữ kết nối sống qua các bộ phát Wi-Fi hay ngắt kết nối im lặng.
  const beat = setInterval(() => { for (const p of phones) p.write(': \n\n'); }, 20000);
  beat.unref();

  return {
    push() { if (!phones.size) return; const data = `data: ${JSON.stringify(snapshot())}\n\n`; for (const p of phones) p.write(data); },
    setToken(t) { token = t; for (const p of phones) p.end(); },
    setPin(p) { pin = p; wrong = []; },
    count: () => phones.size,
    listen: (preferred, host = '0.0.0.0') => listen(server, preferred, host),
    async listenSecure(preferred, { key, cert }, host = '0.0.0.0') {
      const port = await listen(secure = https.createServer({ key, cert }, answer), preferred, host);
      headers['Content-Security-Policy'] = headers['Content-Security-Policy'].replace("connect-src 'self'", `connect-src 'self' https://*:${port}`); // trang http hỏi thử xem điện thoại đã chịu khóa này chưa
      return port;
    },
    setCertificate: ({ key, cert }) => secure?.setSecureContext({ key, cert }),
    close: () => { clearInterval(beat); for (const p of phones) p.end(); server.close(); secure?.close(); },
  };
}

module.exports = { createRemote, newToken };
