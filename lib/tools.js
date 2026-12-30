// yt-dlp và FFmpeg: tải một lần từ GitHub, kiểm tra mã băm, tự lấy bản yt-dlp mới mỗi ngày.
// Dùng bản yt-dlp đã giải nén vì bản một file phải tự bung ra mỗi lần chạy nên mở chậm hơn.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { pipeline } = require('stream/promises');
const { Readable, Transform } = require('stream');
const { tr } = require('./lang');

const DAY = 24 * 60 * 60 * 1000;
const WIN = process.platform === 'win32';
const YTDLP = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';
const ZIP = WIN ? 'yt-dlp_win.zip' : 'yt-dlp_linux.zip';
const EXE = WIN ? 'yt-dlp.exe' : 'yt-dlp_linux';
const FFMPEG = {
  win32: { url: 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-win32-x64.gz', sha: '8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77' },
  linux: { url: 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-linux-x64.gz', sha: 'bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa' },
}[process.platform];

// Windows 10 trở lên có sẵn tar.exe, đọc được cả file zip.
const TAR = WIN ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
const run = (bin, args) => new Promise((ok, no) => execFile(bin, args, { windowsHide: true, maxBuffer: 1e8 }, (e, out, err) => (e ? no(new Error(String(err || e.message).trim().slice(-300))) : ok(out))));

function createTools({ dir, runtime = process.execPath, fetch = globalThis.fetch, now = Date.now, onProgress = () => {}, onLog = () => {} }) {
  const tools = path.join(dir, 'cong-cu');
  const ffmpeg = path.join(tools, WIN ? 'ffmpeg.exe' : 'ffmpeg');
  const stampFile = path.join(tools, 'phien-ban.json');
  fs.mkdirSync(tools, { recursive: true });
  let stamp = {};
  try { stamp = JSON.parse(fs.readFileSync(stampFile, 'utf8')); } catch { /* lần chạy đầu */ }

  const folder = (sha) => path.join(tools, 'yt-dlp-' + String(sha).slice(0, 12));
  const ytdlp = () => path.join(folder(stamp.zip), EXE);
  const have = () => !!stamp.zip && fs.existsSync(path.join(folder(stamp.zip), 'xong')) && fs.existsSync(ytdlp());

  // Dọn bản cũ khi vừa mở phần mềm, lúc chưa có lệnh nào đang dùng chúng.
  for (const f of fs.readdirSync(tools)) {
    if (f.startsWith('yt-dlp') && path.join(tools, f) !== folder(stamp.zip)) { try { fs.rmSync(path.join(tools, f), { recursive: true, force: true }); } catch { /* lần sau dọn tiếp */ } }
  }

  async function fetchTo(url, file, { sha, gunzip = false, label, onPart = null }) {
    const tmp = file + '.part';
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok || !res.body) throw new Error(tr`Không tải được ${label} (mã ${res.status}).`);
    const total = +res.headers.get('content-length') || 0;
    const hash = crypto.createHash('sha256');
    let done = 0;
    const meter = new Transform({ transform(chunk, _enc, cb) { hash.update(chunk); done += chunk.length; if (onPart) onPart(done); else if (total) onProgress({ step: 'tools', label, percent: (done / total) * 100 }); cb(null, chunk); } });
    try {
      await pipeline([Readable.fromWeb(res.body), meter, ...(gunzip ? [zlib.createGunzip()] : []), fs.createWriteStream(tmp, { mode: 0o755 })]);
      if (hash.digest('hex') !== sha) throw new Error(tr`${label} tải về không đúng mã kiểm tra, đã hủy.`);
      fs.renameSync(tmp, file);
    } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  }

  async function refreshYtdlp() {
    const res = await fetch(YTDLP + 'SHA2-256SUMS', { redirect: 'follow' });
    if (!res.ok) throw new Error(tr`Không kiểm tra được bản yt-dlp mới (mã ${res.status}).`);
    const line = (await res.text()).split('\n').find((l) => l.trim().split(/\s+/)[1] === ZIP);
    if (!line) throw new Error(tr('Không thấy mã kiểm tra của yt-dlp.'));
    const sha = line.trim().split(/\s+/)[0];
    if (sha !== stamp.zip || !have()) {
      const zip = path.join(tools, 'moi.zip'), to = folder(sha);
      await fetchTo(YTDLP + ZIP, zip, { sha, label: 'yt-dlp' });
      fs.rmSync(to, { recursive: true, force: true });
      fs.mkdirSync(to, { recursive: true });
      if (WIN) await run(TAR, ['-xf', zip, '-C', to]);
      else await run('unzip', ['-q', zip, '-d', to]);
      fs.writeFileSync(path.join(to, 'xong'), '');
      fs.rmSync(zip, { force: true });
      onLog('cập nhật yt-dlp', { sha: sha.slice(0, 12) });
    }
    stamp = { zip: sha, checkedAt: now() };
    fs.writeFileSync(stampFile, JSON.stringify(stamp));
  }
  let refreshing = null;
  const refresh = () => (refreshing ??= refreshYtdlp().finally(() => { refreshing = null; }));

  let preparing = null;
  function ensure() {
    preparing ??= (async () => {
      const jobs = [];
      if (FFMPEG && !fs.existsSync(ffmpeg)) jobs.push(fetchTo(FFMPEG.url, ffmpeg, { sha: FFMPEG.sha, gunzip: true, label: 'FFmpeg' }));
      if (!have()) jobs.push(refresh());
      // Đã có bản dùng được thì kiểm tra bản mới ở phía sau, không bắt bài hát phải chờ.
      else if (now() - (stamp.checkedAt || 0) > DAY) refresh().catch((e) => onLog('chưa cập nhật được yt-dlp', { message: e.message }));
      await Promise.all(jobs);
    })().catch((e) => { preparing = null; throw e; });
    return preparing;
  }

  // Chạy yt-dlp. Mỗi dòng in ra được đưa cho onLine, lỗi được rút gọn còn một dòng.
  function yt(args, { signal, onLine } = {}) {
    const common = ['--ignore-config', '--encoding', 'utf-8', '--no-warnings', '--no-playlist', '--socket-timeout', '15', '--no-js-runtimes', '--js-runtimes', `node:${runtime}`];
    return new Promise((resolve, reject) => {
      const child = spawn(ytdlp(), [...common, ...args], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PYTHONUTF8: '1' }, windowsHide: true, signal });
      let err = '', out = '', rest = '';
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (d) => {
        if (!onLine) { out += d; return; }
        const lines = (rest + d).split(/\r?\n/);
        rest = lines.pop();
        lines.forEach(onLine);
      });
      child.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
      child.on('error', (e) => reject(e.name === 'AbortError' ? new Error(tr('Đã hủy tải.')) : e));
      child.on('close', (code) => {
        if (code === 0) return resolve(out);
        const line = err.split(/\r?\n/).filter((l) => l.includes('ERROR')).pop();
        reject(new Error(line ? line.replace(/^ERROR:\s*/, '') : tr`yt-dlp dừng với mã ${code}.`));
      });
    });
  }

  // Tiếng của một video thành mẫu 16 bit, một kênh, để phân tích. Chỉ lấy 20 phút đầu.
  function pcm(file, rate) {
    return new Promise((ok, no) => {
      const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-t', '1200', '-ac', '1', '-ar', String(rate), '-f', 's16le', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      const parts = [];
      child.stdout.on('data', (d) => parts.push(d));
      child.on('error', no);
      child.on('close', (code) => { const b = Buffer.concat(parts); if (code || b.length < 2) no(new Error(tr('Không đọc được tiếng của video.'))); else ok(new Int16Array(b.buffer, b.byteOffset, b.length >> 1)); });
    });
  }

  // Hỏi FFmpeg trong file có gì: dài bao nhiêu giây, hình và tiếng nén kiểu nào.
  function probe(file) {
    return new Promise((ok) => {
      const child = spawn(ffmpeg, ['-hide_banner', '-i', file], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }); let text = '';
      child.stderr.setEncoding('utf8'); child.stderr.on('data', (d) => { text = (text + d).slice(0, 20000); });
      child.on('error', () => ok(null));
      child.on('close', () => {
        const [, h, m, s] = /Duration: (\d+):(\d+):([\d.]+)/.exec(text) || [], video = text.split('\n').find((l) => /Stream #.*Video:/.test(l) && !/attached pic/.test(l)), audio = text.split('\n').find((l) => /Stream #.*Audio:/.test(l));
        const [, vcodec = null, rest = ''] = /Video: (\w+)(.*)/.exec(video || '') || [];
        ok(video || audio ? { duration: h === undefined ? 0 : +h * 3600 + +m * 60 + +s, vcodec, pixels: /(yuvj?4\d\d\w*|rgb\w*|gray\w*)/.exec(rest)?.[1] || '', acodec: /Audio: (\w+)/.exec(audio || '')?.[1] || null } : null);
      });
    });
  }
  // Chạy FFmpeg và báo đã làm tới giây nào của bài.
  function convert(args, { signal, onTime = () => {} } = {}) {
    return new Promise((ok, no) => {
      const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1', '-y', ...args], { windowsHide: true, signal, stdio: ['ignore', 'pipe', 'pipe'] }); let err = '';
      child.stdout.setEncoding('utf8'); child.stdout.on('data', (d) => { const t = [...d.matchAll(/out_time_us=(\d+)/g)].at(-1); if (t) onTime(t[1] / 1e6); });
      child.stderr.on('data', (d) => { err = (err + d).slice(-600); });
      child.on('error', (e) => no(e.name === 'AbortError' ? new Error(tr('Đã hủy chuyển đổi.')) : e));
      child.on('close', (code) => (code ? no(new Error(err.trim() || tr`FFmpeg dừng với mã ${code}.`)) : ok()));
    });
  }

  // Bung một phần gói npm, bỏ thư mục "package" bọc ngoài.
  const untar = (tgz, to, only) => run(TAR, ['-xzf', tgz, '-C', to, '--strip-components=1', ...only]);

  return { ensure, refresh, yt, pcm, probe, convert, fetchTo, untar, ffmpeg: () => (fs.existsSync(ffmpeg) ? ffmpeg : null), runFfmpeg: (args) => run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args]), folder, tools };
}

module.exports = { createTools, EXE };
