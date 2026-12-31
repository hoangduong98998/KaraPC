// Tách giọng ca sĩ của một bài thành: phần nhạc, tiếng ca sĩ riêng, và các nốt ca sĩ hát. Phần nhạc phát được ngay khi vừa tách xong đoạn đang hát.
// Bộ tách giọng tải một lần (khoảng 180 MB), chạy ngay trên máy. Kết quả được giữ và xóa cùng với video, xem shelf.js.
const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
const { tr } = require('./lang');

const GIVE_WAY = new Error('Nhường cho bài đang hát.');
const LONGEST = 12 * 60;
const V = '1.31.1', NPM = 'https://registry.npmjs.org/';
const PACKS = [
  { name: 'onnxruntime-node', url: `${NPM}onnxruntime-node/-/onnxruntime-node-${V}.tgz`, sha: 'd7a3de2b1bba92614abc74af909cc0ba4f4dd5347735418794edeb58cfef2d22', size: 115391311, only: ['package/package.json', 'package/dist', `package/bin/napi-v6/${process.platform}/${process.arch}`] },
  { name: 'onnxruntime-common', url: `${NPM}onnxruntime-common/-/onnxruntime-common-${V}.tgz`, sha: '967acac0c2a22122461e526aeda07305da7289d94f276920d8a6919483f07bfc', size: 72322, only: ['package'] },
];
const MODEL = { file: 'UVR-MDX-NET-Inst_HQ_3.onnx', url: 'https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR-MDX-NET-Inst_HQ_3.onnx', sha: '317554b07fe1ea5279a77f2b1520a41ea4b93432560c4ffd08792c30fddf9adc' };

// Thư viện chạy mô hình, dùng chung cho việc tách giọng và nhận giọng nói. Hai việc cùng cần thì chỉ tải một lần.
const homeOf = (tools) => path.join(tools.tools, 'tach-giong-' + V), packOf = (tools, p) => path.join(homeOf(tools), 'node_modules', p.name), hasRuntime = (tools) => PACKS.every((p) => fs.existsSync(path.join(packOf(tools, p), 'xong'))), fetching = new WeakMap();
const RUNTIME = PACKS.reduce((a, p) => a + p.size, 0);
function fetchRuntime(tools, label, onPart) {
  if (!fetching.has(tools)) fetching.set(tools, (async () => {
    let done = 0;
    for (const p of PACKS) {
      const to = packOf(tools, p);
      if (fs.existsSync(path.join(to, 'xong'))) continue;
      const tgz = path.join(homeOf(tools), p.name + '.tgz');
      fs.mkdirSync(path.dirname(to), { recursive: true });
      await tools.fetchTo(p.url, tgz, { sha: p.sha, label, onPart: onPart && ((n) => onPart(done + n)) }); done += p.size;
      fs.rmSync(to, { recursive: true, force: true });
      fs.mkdirSync(to, { recursive: true });
      await tools.untar(tgz, to, p.only);
      fs.writeFileSync(path.join(to, 'xong'), '');
      fs.rmSync(tgz, { force: true });
    }
    return packOf(tools, PACKS[0]);
  })().finally(() => fetching.delete(tools)));
  return fetching.get(tools);
}

// Chạy bằng chính Electron ở chế độ Node, vì trong tiến trình phụ thường của Electron thư viện này bị dừng đột ngột.
// onnxruntime tự gửi số liệu sử dụng về Microsoft nếu không đặt ORT_DISABLE_TELEMETRY.
const openWorker = () => fork(path.join(__dirname, 'separate-worker.js'), [], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ORT_DISABLE_TELEMETRY: '1' }, execArgv: [], windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
const HEAD = 44, BYTES = 4; // phần đầu file WAV, và số byte mỗi mẫu (hai kênh 16 bit)

// File WAV đang được ghi dần, không theo thứ tự. Ai đọc tới chỗ chưa có thì chờ.
class GrowingWav {
  constructor(file, total) { Object.assign(this, { file, size: HEAD + total * BYTES, have: [[0, HEAD]], waiting: new Set() }); }
  add(from, to) {
    const list = [...this.have, [HEAD + from * BYTES, HEAD + to * BYTES]].sort((x, y) => x[0] - y[0]); this.have = [];
    for (const x of list) { const last = this.have.at(-1); if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1]); else this.have.push(x); }
    this.wake();
  }
  stop() { this.stopped = true; this.wake(); }
  wake() { for (const f of this.waiting) f(); this.waiting.clear(); }
  async *read(from, to, signal) {
    for (let pos = from; pos <= to;) {
      const part = this.have.find(([a, b]) => pos >= a && pos < b);
      if (!part) {
        if (this.stopped) throw new Error(tr('Đã ngừng tách giọng.'));
        if (signal?.aborted) return;
        await new Promise((r) => { this.waiting.add(r); signal?.addEventListener('abort', r, { once: true }); });
        continue;
      }
      const buf = Buffer.alloc(Math.min(to + 1, part[1], pos + 262144) - pos), h = await fs.promises.open(this.file, 'r');
      try { await h.read(buf, 0, buf.length, pos); } finally { await h.close(); }
      yield buf;
      pos += buf.length;
    }
  }
}

// getChoice, setChoice: nhớ cách chạy nhanh nhất trên máy này.
function createSplitter({ dir, tools, worker = openWorker, getChoice = () => null, setChoice = () => {}, now = Date.now, onProgress = () => {}, onLog = () => {} }) {
  const out = path.join(dir, 'tach-giong'), home = homeOf(tools), jobs = new Map(), line = [];
  let busy = null, idle = null, held = null, tidying = null, front; // held: bài đang phát từ file đã tách. front: bài đang ở màn hình chiếu, chỉ bài này được ưu tiên
  fs.mkdirSync(out, { recursive: true });
  const at = (key, end) => path.join(out, `${key}.${end}`), wipe = (file) => { try { fs.rmSync(file, { force: true }); } catch { /* đang phát, lần mở sau dọn tiếp */ } };
  // File tạm, và file tiếng đang ghi dở khi phần mềm bị tắt giữa chừng (chưa có not.json).
  for (const f of fs.readdirSync(out)) if (f.includes('.tam') || (f.endsWith('.wav') && !fs.existsSync(at(f.split('.')[0], 'not.json')))) wipe(path.join(out, f));

  let preparing = null;
  function prepare() {
    preparing ??= (async () => {
      const runtime = await fetchRuntime(tools, tr('bộ tách giọng'));
      const model = path.join(home, MODEL.file);
      if (!fs.existsSync(model)) await tools.fetchTo(MODEL.url, model, { sha: MODEL.sha, label: tr('mô hình tách giọng') });
      return { runtime, model };
    })().catch((e) => { preparing = null; throw e; });
    return preparing;
  }

  const either = (key, name) => ['m4a', 'wav'].map((x) => at(key, `${name}.${x}`)).find((f) => fs.existsSync(f));
  function cached(key) {
    const file = at(key, 'not.json'), music = either(key, 'nhac'), voice = either(key, 'giong');
    try { return music && voice ? { music, voice, notes: JSON.parse(fs.readFileSync(file, 'utf8')) } : null; } catch { return null; }
  }

  // Giữ tiến trình đang rảnh cho bài sau. Nó tự tắt khi lâu không có việc.
  function rest(child) { idle = child; child.on('error', () => {}); child.once('exit', () => { if (idle === child) idle = null; }); child.once('disconnect', () => { if (idle === child) idle = null; }); }
  function ask(job, message) {
    return new Promise((ok, no) => {
      const child = job.child = idle?.connected ? idle : worker(); idle = null;
      const end = (f, v) => { for (const e of ['message', 'exit', 'error', 'disconnect']) child.removeAllListeners(e); child.on('error', () => {}); f(v); };
      child.on('message', (m) => {
        if (m.choice) { setChoice(m.choice); onLog('chọn cách tách giọng', m); }
        if (m.ready && message.music) {
          job.grow ??= { music: new GrowingWav(message.music, m.total), voice: new GrowingWav(message.voice, m.total) };
          for (const g of Object.values(job.grow)) g.add(...m.ready);
          if (!job.started && !job.halt) { job.started = true; job.onStart(job.grow); } // đang bị ngắt thì hai file này sắp bỏ
        }
        if (m.part) job.onPart?.(m.part);
        if (m.percent !== undefined) { job.percent = m.percent; onProgress(job); }
        if (m.error) { child.kill(); end(no, new Error(tr(m.error))); }
        if (m.halted) { end(no, GIVE_WAY); rest(child); }
        if (m.done) { end(ok, m); rest(child); }
      });
      child.on('error', no);
      child.on('exit', () => end(no, new Error(job.stopped ? tr('Đã hủy tách giọng.') : tr('Bộ tách giọng dừng đột ngột.'))));
      child.send(message);
    });
  }
  // only: chỉ cần các nốt ca sĩ hát, không cần giữ tiếng.
  async function make(job, file) {
    const { key, only } = job, tmp = (name) => at(key, `tam.${name}`), check = () => { if (job.stopped) throw new Error(tr('Đã hủy tách giọng.')); if (job.halt) throw GIVE_WAY; }, from = now();
    const files = { notes: tmp('not'), ...(only ? {} : { music: at(key, 'nhac.wav'), voice: at(key, 'giong.wav') }) };
    try {
      await tools.ensure();
      const set = await prepare();
      check();
      if (!only) for (const end of ['not.json', 'nhac.mp4', 'nhac.m4a', 'giong.m4a']) wipe(at(key, end)); // bản cũ không dùng được nữa, để lại thì file đang ghi dở bị coi là đã xong
      const r = await ask(job, { ...set, ...files, ffmpeg: tools.ffmpeg(), file, from: job.from, parts: only && job.first, slow: slowly && (only || !job.first), longest: LONGEST, choice: getChoice() });
      check();
      onLog('tách giọng xong', { key, seconds: r.seconds, total: Math.round((now() - from) / 1000), engine: r.engine, notes: r.notes, ...r.detail });
      if (only) return JSON.parse(fs.readFileSync(files.notes, 'utf8'));
      fs.copyFileSync(files.notes, at(key, 'not.json'));
      return cached(key);
    } catch (e) {
      for (const g of Object.values(job.grow || {})) g.stop();
      if (!only) { wipe(files.music); wipe(files.voice); }
      throw e;
    } finally { wipe(files.notes); }
  }
  // File WAV gọn cho lúc tách nhưng to (40 MB mỗi bài), nên khi rảnh thì nén lại. Bài đang phát thì giữ file cũ tới lúc dọn.
  async function shrink() {
    if (tidying) return;
    tidying = {};
    try {
      for (const f of fs.readdirSync(out).filter((x) => /\.(nhac|giong)\.wav$/.test(x))) {
        const key = f.split('.')[0], wav = path.join(out, f), to = wav.replace(/wav$/, 'm4a'), tmp = at(key, `tam.${f.split('.')[1]}.m4a`), done = () => fs.existsSync(at(key, 'not.json')), quiet = () => key !== held && !busy;
        if (!quiet() || !done()) continue;
        if (!fs.existsSync(to)) { tidying = { key }; await tools.runFfmpeg(['-i', wav, '-c:a', 'aac', '-b:a', '192k', tmp]); tidying = {}; if (done()) fs.renameSync(tmp, to); else { fs.rmSync(tmp, { force: true }); continue; } }
        if (key !== held) fs.rmSync(wav, { force: true });
      }
    } catch (e) { onLog('chưa nén được bản tách giọng', { message: e.message }); } finally { tidying = null; }
  }

  async function next() {
    if (busy || !line.length) return;
    const job = busy = line.shift();
    try { if (job.stopped) throw new Error(tr('Đã hủy tách giọng.')); job.ok(await make(job, job.file)); } catch (e) { if (e === GIVE_WAY && !job.stopped) { Object.assign(job, { grow: null, started: false, percent: 0, halt: false, child: null }); const ahead = line.findIndex((x) => !x.first); line.splice(job.first && ahead >= 0 ? ahead : line.length, 0, job); } else job.no(e); } // đứng sau bài vừa chen ngang
    busy = null;
    if (line.length) next(); else shrink();
  }
  let slowly = false; // máy đang đuối sức: việc chỉ lấy nốt và việc làm sẵn cho bài sau thì chậm lại, còn người hát đang chờ tắt giọng ca sĩ thì vẫn làm nhanh
  const songOf = (key) => key.replace(/^not-/, '');
  function start(key, file, { first = false, only = false, from = 0, onStart = () => {}, onPart = null }) {
    if (front !== undefined && songOf(key) !== front) first = false; // bài đã rời màn hình thì không được ngắt việc của bài đang hát
    let job = jobs.get(key);
    if (!job || job.stopped) {
      const mine = job = { key, file, only, from, percent: 0, stopped: false, child: null, onStart: () => { for (const f of mine.starts) f(mine.grow); mine.starts = []; }, starts: [] };
      job.done = new Promise((ok, no) => Object.assign(mine, { ok, no })).finally(() => { if (jobs.get(key) === mine) jobs.delete(key); onProgress(mine); });
      job.done.catch(() => {});
      jobs.set(key, job);
      line.push(job);
    }
    if (onPart) job.onPart = onPart;
    if (job.started && !job.halt) onStart(job.grow); else { job.starts.push(onStart); if (first) job.from = from; }
    if (first) { for (const x of jobs.values()) if (songOf(x.key) !== songOf(key)) x.first = false; job.first = true; } // chỉ bài đang hát được ưu tiên
    if (first && line.includes(job)) line.unshift(...line.splice(line.indexOf(job), 1));
    if (first && !only && busy === job && slowly && job.child?.connected) job.child.send({ slow: false });
    // Người hát đang chờ: việc làm sẵn cho bài khác dừng lại, lát nữa làm tiếp từ đầu. Mô hình vẫn mở nên không mất công mở lại.
    if (first && busy && busy !== job && (!busy.first || (busy.only && !only))) { busy.halt = true; if (busy.child?.connected) busy.child.send({ halt: true }); }
    next();
    return job.done;
  }

  return {
    cached,
    // Mỗi lúc chỉ tách một bài, bài đang hát (first) được làm trước. Gọi lại khi đang tách thì dùng chung một lượt.
    // onStart: gọi khi đoạn đầu tiên đã nghe được, kèm hai file đang ghi dần.
    get(key, file, o = {}) { const hit = cached(key); return hit ? Promise.resolve(hit) : start(key, file, o); },
    use(key) { held = key; if (!busy) shrink(); },
    // Bài vừa lên màn hình chiếu, null khi không hát bài nào.
    lead(key) { front = key; for (const x of jobs.values()) if (songOf(x.key) !== key) x.first = false; },
    // Mở sẵn mô hình khi có bài mà người hát có thể muốn tắt giọng, để lúc bấm chỉ phải chờ vài giây.
    // fetch: chắc chắn sẽ cần, nên chưa có mô hình thì tải luôn.
    warm(fetch = false) { if (busy || idle || (!fetch && (!getChoice() || !fs.existsSync(path.join(home, MODEL.file))))) return; prepare().then((set) => { if (busy || idle || !getChoice()) return; const child = worker(); rest(child); child.send({ warm: true, ...set, choice: getChoice() }); }, () => {}); },
    // Chỉ lấy các nốt ca sĩ hát trong một file tiếng. onPart: nhận dần các nốt quanh chỗ đang hát, khi việc này đang được ưu tiên.
    notes: (key, file, o = {}) => start('not-' + key, file, { ...o, only: true }),
    slow(on) { slowly = on; if (busy && (busy.only || !busy.first) && busy.child?.connected) busy.child.send({ slow: on }); },
    // Việc đang nằm chờ mà bài đã tới lượt hát: đưa lên đầu.
    hurry(key) { const job = jobs.get(key); if (!job || job.stopped) return; start(key, job.file, { first: true, only: job.only, from: job.from }); if (job.only && busy === job && job.child?.connected) job.child.send({ parts: true }); },
    // Người hát tua tới chỗ khác: làm chỗ đó trước.
    hint(key, time) { const job = jobs.get(key); if (job && busy === job && job.child?.connected) job.child.send({ time }); else if (job) job.from = time; },
    // gentle: chỉ bảo dừng, để mô hình còn mở cho bài kế tiếp.
    cancel(key, gentle = false) { const job = jobs.get(key); if (job) { job.stopped = true; if (gentle && job.child?.connected) job.child.send({ halt: true }); else job.child?.kill(); if (line.includes(job)) { line.splice(line.indexOf(job), 1); job.no(new Error(tr('Đã hủy tách giọng.'))); } } },
    stopAll() { for (const j of jobs.values()) { j.stopped = true; j.child?.kill(); } idle?.kill(); idle = null; },
    progress: (key) => (jobs.has(key) && !jobs.get(key).stopped ? jobs.get(key).percent : null),
    ready: () => fs.existsSync(path.join(home, MODEL.file)),
    idle: () => !busy && !line.length && !tidying,
    // Các bài đã tách: mã bài, dung lượng và lần dùng gần nhất. shelf.js quyết định giữ hay xóa.
    list() {
      const all = {};
      for (const f of fs.readdirSync(out)) {
        const key = f.split('.')[0];
        try { const s = fs.statSync(path.join(out, f)), x = all[key] ??= { key, bytes: 0, used: 0 }; x.bytes += s.size; x.used = Math.max(x.used, s.mtimeMs); } catch { /* vừa bị xóa */ }
      }
      return Object.values(all).filter((x) => !jobs.has(x.key));
    },
    touch(key) { try { fs.utimesSync(at(key, 'not.json'), now() / 1000, now() / 1000); } catch { /* bài này chưa tách */ } },
    // Trả về false khi còn file đang phát, lần sau xóa tiếp.
    remove(key) {
      if (jobs.has(key) || held === key || tidying?.key === key) return false; // đang nén thì vài giây nữa mới xóa được
      let ok = true;
      for (const f of fs.readdirSync(out)) if (f.split('.')[0] === key) { try { fs.rmSync(path.join(out, f), { force: true }); } catch { ok = false; } }
      return ok;
    },
  };
}
module.exports = { createSplitter, GrowingWav, PACKS, MODEL, RUNTIME, fetchRuntime, hasRuntime };
