// Tự cập nhật: theo dõi bản mới trên GitHub, tải bộ cài lúc không ai hát, rồi cài khi đóng phần mềm.
// Bộ cài chỉ được chạy khi đúng mã SHA-256 mà GitHub ghi cho file đó.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pipeline } = require('stream/promises');
const { Readable, Transform } = require('stream');
const about = require('./about');
const { tr } = require('./lang');

const HOUR = 60 * 60 * 1000;
const TRIES = 2; // tự cài hỏng chừng này lần thì thôi, để người dùng tự tải về cài
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const start = (file, args) => spawn(file, args, { cwd: path.dirname(file), detached: true, stdio: 'ignore' }).unref();

// canInstall: chỉ bản đã cài vào máy mới tự cài đè được. busy: đang hát hoặc còn bài chờ thì chưa tải, để dành mạng cho bài hát.
function createUpdater({ dir, version = about.about.version, latest = about.latest, fetch = globalThis.fetch, canInstall = true, busy = () => false, run = start, pause = 30000, onChange = () => {}, onLog = () => {} }) {
  const at = (name) => path.join(dir, name), nameOf = (v) => `KaraPC-Setup-${v}.exe`, triesFile = at('lan-thu.json');
  let view = { step: '', version: '', percent: 0 }, ready = null, job = null, timer = null, on = false, hurry = false, wake = () => {};
  const show = (change) => { view = { ...view, ...change }; onChange({ ...view }); };
  const tries = (v) => { try { const t = JSON.parse(fs.readFileSync(triesFile, 'utf8')); return t.version === v ? +t.count || 0 : 0; } catch { return 0; } };
  const sum = (file) => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', (d) => h.update(d)).on('error', no).on('end', () => ok(h.digest('hex'))); });

  // Dọn bộ cài cũ và file tải dở, chỉ chừa bộ cài của bản đang chờ.
  function tidy(keep = '') {
    let names = []; try { names = fs.readdirSync(dir); } catch { return; }
    for (const n of names) { const v = /^KaraPC-Setup-(.+)\.exe$/.exec(n)?.[1]; if (n.endsWith('.tam') || (v && v !== keep && (keep || !about.newer(v, version)))) { try { fs.rmSync(at(n), { force: true }); } catch { /* lần sau dọn tiếp */ } } }
  }

  async function load({ version: v, file }) {
    const to = at(nameOf(v)), tmp = `${to}.tam`;
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(to)) { if (await sum(to) === file.sha) return to; fs.rmSync(to, { force: true }); }
    show({ step: 'load', version: v, percent: 0 });
    const res = await fetch(file.url, { redirect: 'follow' });
    if (!res.ok || !res.body) throw new Error(tr`Không tải được bản mới (mã ${res.status}).`);
    const hash = crypto.createHash('sha256'); let done = 0;
    const meter = new Transform({ transform(chunk, _enc, cb) {
      done += chunk.length; if (done > file.size) return cb(new Error(tr('Bộ cài tải về không đúng dung lượng, đã hủy.')));
      hash.update(chunk); const percent = Math.floor((done / file.size) * 100); if (percent !== view.percent) show({ percent }); cb(null, chunk);
    } });
    try {
      await pipeline([Readable.fromWeb(res.body), meter, fs.createWriteStream(tmp)]);
      if (done !== file.size || hash.digest('hex') !== file.sha) throw new Error(tr('Bộ cài tải về không đúng mã kiểm tra, đã hủy.'));
      for (let i = 0; ; i++) { try { fs.renameSync(tmp, to); break; } catch (e) { if (i >= 20) throw e; await wait(250); } } // phần mềm diệt virus có thể giữ file mới một lúc
    } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
    return to;
  }

  async function look() {
    const found = await latest({ now: version });
    if (!found.newer) { ready = null; tidy(); show({ step: '', version: '', percent: 0 }); return found; }
    if (ready?.version === found.version) return found;
    if (!canInstall || !found.file || tries(found.version) >= TRIES) { ready = null; show({ step: 'page', version: found.version }); return found; }
    while (!hurry && busy()) { await Promise.race([wait(pause), new Promise((r) => { wake = r; })]); if (!on && !hurry) return found; }
    const file = await load(found);
    ready = { version: found.version, file, sha: found.file.sha }; tidy(found.version);
    onLog('đã tải bản mới', { version: found.version }); show({ step: 'ready', version: found.version, percent: 100 });
    return found;
  }
  // byHand: người dùng tự bấm, nên tải ngay kể cả khi đang có bài chờ.
  const check = (byHand = false) => { if (byHand) { hurry = true; wake(); } return (job ??= look().catch((e) => { if (view.step === 'load') show({ step: ready ? 'ready' : '', version: ready?.version || '', percent: 0 }); throw e; }).finally(() => { job = null; hurry = false; })); };

  async function watch() {
    let next = 6 * HOUR;
    try { await check(); } catch (e) { next = HOUR / 2; onLog('chưa xem được bản mới', { message: e.message }); }
    if (on) timer = setTimeout(watch, next);
  }
  return {
    view: () => ({ ...view }), check, tidy,
    follow(yes, delay = 8000) { if (on === !!yes) return; on = !!yes; clearTimeout(timer); if (on) timer = setTimeout(watch, delay); },
    pending: () => !!ready,
    // Gọi ngay trước khi thoát. Bộ cài chờ KaraPC tắt hẳn rồi mới chép đè. reopen: cài xong thì mở lại.
    install({ reopen = false } = {}) {
      if (!ready) return false;
      const { version: v, file, sha } = ready;
      try {
        if (crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== sha) throw new Error(tr('bộ cài đã bị thay đổi'));
        fs.writeFileSync(triesFile, JSON.stringify({ version: v, count: tries(v) + 1 }));
        run(file, ['/S', '--updated', ...(reopen ? ['--force-run'] : [])]); onLog('cài bản mới', { version: v, reopen }); return true;
      } catch (e) { onLog('chưa cài được bản mới', { message: e.message }); ready = null; show({ step: '', version: '', percent: 0 }); return false; }
    },
  };
}
module.exports = { createUpdater };
