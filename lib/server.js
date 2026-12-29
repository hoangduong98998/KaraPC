// Máy chủ web nội bộ, chỉ nghe ở 127.0.0.1. YouTube cần trang chứa trình phát
// có địa chỉ http để nhận HTTP Referer, nên không mở bằng file://.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { tr, dressed } = require('./lang');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.flac': 'audio/flac', '.aac': 'audio/aac', '.opus': 'audio/ogg', '.ogv': 'video/ogg',
};

// Link video trên mạng đi qua máy chủ này để phần mềm đổi được tông.
async function proxy(target, req, res) {
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  try {
    const r = await fetch(target, { method: req.method, headers: req.headers.range ? { range: req.headers.range } : {}, signal: abort.signal });
    const headers = { 'Cache-Control': 'no-store' };
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) if (r.headers.get(h)) headers[h] = r.headers.get(h);
    res.writeHead(r.status, headers);
    if (req.method === 'HEAD' || !r.body) return res.end();
    Readable.fromWeb(r.body).on('error', () => res.destroy()).pipe(res);
  } catch { if (!res.headersSent) res.writeHead(502); res.end(); }
}

// File đang tải dần: gửi phần đã có, phần chưa có thì chờ tải tới.
function sendGrowing(source, mime, req, res) {
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), from = m ? +m[1] : 0, to = m && m[2] ? Math.min(+m[2], source.size - 1) : source.size - 1;
  if (from > to) return res.writeHead(416, { 'Content-Range': `bytes */${source.size}` }).end();
  res.writeHead(m ? 206 : 200, { 'Content-Type': mime.split(';')[0], 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Length': to - from + 1, ...(m ? { 'Content-Range': `bytes ${from}-${to}/${source.size}` } : {}) });
  if (req.method === 'HEAD') return res.end();
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  Readable.from(source.read(from, to, gone.signal)).on('error', () => res.destroy()).pipe(res);
}

function createServer(root) {
  const media = new Map();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
    let file;
    if (url.pathname.startsWith('/media/')) file = media.get(url.pathname.slice(7));
    else {
      const rel = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
      const full = path.join(root, rel);
      if (/^(ui|lib)[/\\]/.test(rel) && full.startsWith(root + path.sep)) file = full;
    }
    if (file && file.source) return sendGrowing(file.source, file.mime, req, res);
    if (/^https?:/.test(file || '')) return proxy(file, req, res);
    const text = file && dressed(file);
    if (text) return res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-store', 'Referrer-Policy': 'strict-origin-when-cross-origin' }).end(text);
    let stat;
    try { stat = file && fs.statSync(file); } catch { /* không có file */ }
    if (!stat || !stat.isFile()) return res.writeHead(404).end(tr('Không tìm thấy'));
    const headers = {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };
    let start = 0, end = stat.size - 1, code = 200;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], end); }
      else start = Math.max(0, stat.size - +m[2]);
      if (start > end) return res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end();
      code = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    }
    headers['Content-Length'] = Math.max(0, end - start + 1);
    res.writeHead(code, headers);
    if (req.method === 'HEAD' || stat.size === 0) return res.end();
    const stream = fs.createReadStream(file, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
  return {
    addMedia(file) { const id = crypto.randomUUID(); media.set(id, file); return `/media/${id}`; },
    listen(preferred) {
      return new Promise((resolve, reject) => {
        const done = () => resolve(server.address().port);
        server.once('error', (e) => {
          if (e.code !== 'EADDRINUSE') return reject(e);
          server.listen(0, '127.0.0.1', done);
        });
        server.listen(preferred, '127.0.0.1', done);
      });
    },
    close: () => server.close(),
  };
}

module.exports = { createServer };
