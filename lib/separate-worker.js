// Tách giọng trong tiến trình riêng để không làm khựng phần mềm. Card đồ họa chạy mô hình, cùng lúc đó các nhân CPU đổi âm thanh ra phổ và ngược lại.
// Phần đang hát được làm trước và ghi ra đĩa ngay, nên chỉ cần vài giây là nghe được bản không có giọng ca sĩ.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const { Worker } = require('worker_threads');
const { performance } = require('perf_hooks');
const say = (m) => process.connected && process.send(m);
const CPUS = os.cpus().length, below = (pid) => { try { os.setPriority(pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* chạy ở mức thường */ } };
const HEAD = 44; // phần đầu của file WAV

// ---------- Các luồng CPU ----------
function createPool(count) {
  const calls = new Map(), idle = [], line = []; let next = 1;
  const pump = () => { while (idle.length && line.length) { const w = idle.pop(), c = line.shift(); w.now = c; calls.set(c.id, c); w.postMessage({ id: c.id, name: c.name, args: c.args }); } };
  const all = Array.from({ length: count }, () => {
    const w = new Worker(path.join(__dirname, 'separate-thread.js'));
    w.on('message', ({ id, result, error }) => { const c = calls.get(id); calls.delete(id); if (c.to) { /* việc gửi cho mọi luồng */ } else idle.push(w); if (error) c.no(new Error(error)); else c.ok(result); pump(); });
    w.on('error', (e) => { for (const c of calls.values()) c.no(e); });
    idle.push(w);
    return w;
  });
  return {
    count,
    run: (name, args) => new Promise((ok, no) => { line.push({ id: next++, name, args, ok, no }); pump(); }),
    everyone: (name, args) => Promise.all(all.map((w) => new Promise((ok, no) => { const id = next++; calls.set(id, { ok, no, to: w }); w.postMessage({ id, name, args }); }))),
  };
}

// ---------- Mô hình ----------
let ort = null, engine = null, pool = null, maths = null, opening = null, working = false; // opening: đang mở mô hình
async function openModel({ runtime, model }, name, threads) {
  ort ??= require(runtime);
  const { MODEL } = maths, [type, id] = name.split(':'), shape = [1, 4, MODEL.bins, MODEL.frames], size = shape.reduce((a, b) => a * b);
  const session = await ort.InferenceSession.create(model, { executionProviders: [type === 'cpu' ? 'cpu' : { name: type, deviceId: +id }], intraOpNumThreads: threads, logSeverityLevel: 3, enableMemPattern: false }); // tắt MemPattern: bớt một nửa bộ nhớ, và DirectML đòi như vậy
  const input = new Float32Array(size), out = new Float32Array(size); // Electron không nhận vùng nhớ do thư viện cấp, nên đưa sẵn chỗ chứa
  return { name, size, close: () => session.release?.(), run: async (x) => { input.set(x); await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, shape) }, { [session.outputNames[0]]: new ort.Tensor('float32', out, shape) }); return out; } };
}
// Lần đầu: chạy thử trên từng card đồ họa và trên CPU, chọn cách nhanh nhất mà ra đúng kết quả. Các lần sau dùng lại.
async function choose(set) {
  const threads = Math.max(2, Math.min(6, CPUS >> 1));
  if (set.choice) { const e = await openModel(set, set.choice, threads).catch(() => null); if (e) return e; }
  let best = await openModel(set, 'cpu', threads);
  const sample = new Float32Array(best.size).map((_, i) => Math.sin(i * 0.37) * 2);
  const time = async (e) => { await e.run(sample); const t = performance.now(), out = await e.run(sample); return { ms: performance.now() - t, out: out.slice() }; };
  const good = await time(best), power = good.out.reduce((a, x) => a + x * x, 0), tried = { cpu: Math.round(good.ms) };
  for (const name of process.platform === 'win32' ? ['dml:1', 'dml:0'] : []) {
    if (tried['dml:1'] < tried.cpu / 3) break; // card rời đã nhanh hẳn: đừng chạy thử trên card đang vẽ màn hình, thử là hình chiếu bị khựng
    try {
      const e = await openModel(set, name, threads), r = await time(e), wrong = r.out.reduce((a, x, i) => a + (x - good.out[i]) ** 2, 0) / power;
      tried[name] = wrong < 0.01 ? Math.round(r.ms) : 'sai kết quả';
      if (wrong < 0.01 && r.ms < (tried[best.name] ?? Infinity) * 0.8) { best.close(); best = e; } else e.close();
    } catch (err) { tried[name] = String(err.message).slice(0, 80); }
  }
  say({ choice: best.name, tried });
  return best;
}

// ---------- Một bài ----------
function decode(ffmpeg, file, longest) {
  return new Promise((ok, no) => {
    const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-t', String(longest), '-f', 'f32le', '-ar', String(maths.RATE), '-ac', '2', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }), parts = []; let n = 0;
    child.stdout.on('data', (d) => { parts.push(d); n += d.length; });
    child.on('error', no);
    child.on('close', (code) => {
      if (code || n < 8000) return no(new Error('Không đọc được tiếng của bài này.'));
      const all = new SharedArrayBuffer(n - (n % 8)), bytes = Buffer.from(all); let at = 0;
      for (const p of parts) { p.copy(bytes, at); at += p.length; }
      ok(all);
    });
  });
}
function wavFile(name, total) {
  const head = Buffer.alloc(HEAD), size = total * 4, fd = fs.openSync(name, 'w');
  head.write('RIFF', 0); head.writeUInt32LE(36 + size, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
  head.writeUInt32LE(maths.RATE, 24); head.writeUInt32LE(maths.RATE * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(size, 40);
  fs.writeSync(fd, head, 0, HEAD, 0); fs.ftruncateSync(fd, HEAD + size);
  return { write: (data, at) => fs.writeSync(fd, Buffer.from(data.buffer, data.byteOffset, data.byteLength), 0, data.byteLength, HEAD + at * 4), close: () => fs.closeSync(fd) };
}

let slow = false; // máy đang đuối sức: nghỉ giữa các phần
let wish = null, halt = false, piecemeal = false; // piecemeal: báo dần các nốt đã nghe được. wish: giây đang hát, đổi khi người dùng tua. halt: dừng bài này ngay để nhường cho bài đang hát
async function work({ file, ffmpeg, music, voice, notes, from = 0, longest = 720, parts: dividing = false, ...set }) {
  halt = false; wish = null; piecemeal = dividing;
  const clock = { start: performance.now() }, since = (k) => { clock[k] = Math.round(performance.now() - clock.start); };
  below(0);
  maths ??= await import('./separate.mjs');
  const { prepare, toNotes } = await import('./melody.mjs'), { MODEL, RATE, cut, createJoiner } = maths;
  pool ??= createPool(Math.max(2, Math.min(6, CPUS - 2)));
  opening ??= choose(set).then((e) => (engine = e)); opening.then(() => since('model'), () => { opening = null; });
  const shared = await decode(ffmpeg, file, longest); since('decode');
  const mix = new Float32Array(shared), total = mix.length >> 1, plan = cut(total, MODEL, music ? 0.2 : 0.05), join = createJoiner(total, plan), { step, trim, core, parts, fade } = plan;
  await opening;

  // Thứ tự làm: từ chỗ đang hát tới hết bài, rồi quay lại phần đầu. Tua thì xếp lại.
  // Riêng đoạn mở đầu làm ngay sau đoạn đang hát, vì trình duyệt đọc đầu file trước rồi mới phát được ở giữa.
  // Chỉ lấy nốt thì các phần gối nhau ít hơn, đỡ phải chạy mô hình khoảng một phần sáu.
  const solid = new Uint8Array(parts); let told = 0, telling = null; // solid: phần đã tách xong. told: lần báo trước gồm mấy phần
  const left = new Set(Array.from({ length: parts }, (_, i) => i)); let order = [], here = 0; // here: phần đang hát
  const arrange = (time) => { const at = Math.max(0, Math.min(parts - 1, Math.floor((time * RATE - fade) / step))); const turn = (p) => (p === at ? 0 : p === 0 && music ? 1 : p > at ? 2 : 3); here = at; told = 0; order = [...left].sort((a, b) => turn(a) - turn(b) || a - b); };
  arrange(wish ?? from); wish = null;
  const take = () => { if (wish !== null) { arrange(wish); wish = null; } const p = order.shift(); if (p !== undefined) left.delete(p); return p; };

  const files = music ? { music: wavFile(music, total), voice: wavFile(voice, total) } : null, mono = new Float32Array(total);
  let finished = 0;
  function write([a, b], part) {
    const n = b - a, song = files && new Int16Array(2 * n), singer = files && new Int16Array(2 * n), clip = (x) => (x > 1 ? 32767 : x < -1 ? -32768 : x * 32767);
    for (let i = 0; i < n; i++) {
      const s = 2 * (a + i), l = join.sum[s] * MODEL.gain, r = join.sum[s + 1] * MODEL.gain, x = mix[s] - l, y = mix[s + 1] - r;
      mono[a + i] = (x + y) / 2;
      if (files) { song[2 * i] = clip(l); song[2 * i + 1] = clip(r); singer[2 * i] = clip(x); singer[2 * i + 1] = clip(y); }
    }
    if (files) { files.music.write(song, a); files.voice.write(singer, a); }
    clock.first ?? since('first');
    solid[part] = 1;
    say({ ready: [a, b], percent: Math.round((++finished / parts) * 97), total });
    if (piecemeal && !telling) tell();
  }
  // Đo cao độ của một đoạn giọng rồi ghi thành nốt, mỗi luồng đo một khúc.
  async function listen(from, to) {
    const v = prepare(mono.subarray(from, to), RATE); if (!v) return [];
    const { count, ...rest } = v, all = new Float32Array(count), jump = Math.ceil(count / (pool.count * 4));
    await pool.everyone('voice', { ...rest, count });
    await Promise.all(Array.from({ length: Math.ceil(count / jump) }, (_, i) => pool.run('pitches', { from: i * jump, to: Math.min(count, (i + 1) * jump) }).then((x) => all.set(x, i * jump))));
    return toNotes(all, v.sr).map(([t, long, midi]) => [+(t + from / RATE).toFixed(2), long, midi]);
  }
  // Các nốt nghe được quanh chỗ đang hát: lần đầu khi có chừng 15 giây, rồi mỗi khi dài thêm hơn nửa.
  function tell() {
    let a = here, b = here; if (!solid[here]) return;
    while (a > 0 && solid[a - 1]) a--; while (b < parts && solid[b]) b++;
    if (b - a < Math.min(parts, Math.max(3, told * 1.6)) || finished === parts) return;
    told = b - a;
    telling = listen(a ? a * step + fade : 0, b === parts ? total : b * step).then((part) => { if (part.length) say({ part }); }).finally(() => { telling = null; });
  }

  const slot = () => ({ input: new SharedArrayBuffer(4 * engine.size), out: new SharedArrayBuffer(4 * engine.size), wave: new SharedArrayBuffer(8 * core) });
  const free = Array.from({ length: pool.count + 2 }, slot), waiting = []; let gpuMs = 0;
  const get = () => (free.length ? Promise.resolve(free.pop()) : new Promise((ok) => waiting.push(ok))), give = (s) => { const w = waiting.shift(); if (w) w(s); else free.push(s); };
  const begin = async (part) => { const s = await get(); return { part, s, ready: pool.run('before', { mix: shared, from: part * step - trim, input: s.input }) }; };
  const ends = [], finish = ({ part, s }) => ends.push(pool.run('after', { out: s.out, wave: s.wave }).then(() => { write(join.add(part, new Float32Array(s.wave)), part); give(s); }));

  const line = [];
  const refill = () => { while (line.length < Math.min(3, pool.count)) { const p = take(); if (p === undefined) return; line.push(begin(p)); } };
  let used = engine.name;
  for (;;) {
    if (halt) { await Promise.allSettled([...line.map((j) => j.then((x) => x.ready)), ...ends]); files?.music.close(); files?.voice.close(); say({ halted: true }); return; }
    refill();
    if (!line.length) break;
    const job = await line.shift(); refill(); await job.ready;
    const t = performance.now(), input = new Float32Array(job.s.input); let out;
    // Card đồ họa hỏng giữa chừng thì chuyển sang CPU, không bỏ dở bài.
    try { out = await engine.run(input); } catch (e) { if (engine.name === 'cpu') throw e; say({ choice: 'cpu', tried: { [engine.name]: String(e.message).slice(0, 80) } }); engine = await openModel(set, 'cpu', Math.max(2, CPUS >> 1)); used = 'cpu'; out = await engine.run(input); }
    const ms = performance.now() - t; gpuMs = gpuMs ? gpuMs * 0.7 + ms * 0.3 : ms;
    new Float32Array(job.s.out).set(out); finish(job);
    if (slow) await new Promise((r) => setTimeout(r, Math.min(1000, ms)));
  }
  await Promise.all(ends); since('separate');
  if (files) { files.music.close(); files.voice.close(); }

  await telling;
  const found = await listen(0, total);
  fs.writeFileSync(notes, JSON.stringify(found)); since('notes');
  const { start: _start, ...times } = clock;
  say({ done: true, seconds: +((performance.now() - clock.start) / 1000).toFixed(1), engine: used, notes: found.length, detail: { ...times, parts, gpuMs: Math.round(gpuMs), threads: pool.count } });
}

// Xong một bài thì nán lại hai phút, bài kế tiếp khỏi phải mở lại mô hình (mất khoảng 9 giây với card đồ họa).
let rest = null;
// warm: chỉ mở sẵn mô hình, chưa tách bài nào.
async function warm({ warm: _warm, ...set }) {
  below(0); maths ??= await import('./separate.mjs');
  opening ??= engine ? Promise.resolve(engine) : choose(set).then((e) => (engine = e));
  await opening; pool ??= createPool(Math.max(2, Math.min(6, CPUS - 2)));
}
process.on('message', (job) => {
  if (job.time !== undefined) { wish = job.time; return; }
  if (job.parts === true && !job.file) { piecemeal = true; return; }
  if (job.halt) { halt = working; return; }
  if (job.slow !== undefined && !job.file) { slow = job.slow; return; }
  slow = !!job.slow;
  clearTimeout(rest);
  const wait = () => { clearTimeout(rest); rest = setTimeout(() => process.exit(0), job.linger ?? 120000); };
  if (job.warm) { warm(job).catch(() => {}).finally(() => { if (!working) wait(); }); return; }
  working = true;
  work(job).catch((e) => say({ error: e.message })).finally(() => { working = false; wait(); });
});
process.on('disconnect', () => process.exit(0));
