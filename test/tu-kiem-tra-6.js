// Tự kiểm tra việc đợi tách lời và chấm bù đoạn đầu. Chạy riêng bằng --selftest-6, hoặc nằm trong --selftest-5.
// Bộ tách giọng và bộ tìm bản đối chứng được thay bằng bộ giả trả lời theo ý bài kiểm tra, nên không cần mạng.
// --selftest-tach: tách thật bằng mô hình (tải khoảng 180 MB nếu chưa có).
const fs = require('fs'), os = require('os'), path = require('path');
const SHOTS = process.env.KARA_SHOT;

module.exports = async function run(k, inside = false) {
  const { tools, splitter, partner, recordings, state, results, queue, stage, control, library, act, addSong, status, loaded, settings, wait } = k, t = results.tests;
  const until = async (fn, ms) => { const from = Date.now(); while (Date.now() - from < ms) { if (await fn()) return +((Date.now() - from) / 1000).toFixed(1) || 0.1; await wait(50); } return false; };
  const playing = (after = 0.3) => status().state === 'playing' && status().time > after;
  const inPanel = (code) => control.webContents.executeJavaScript(code), onStage = (code) => stage.webContents.executeJavaScript(code);
  const see = (id) => onStage(`(() => { const e = document.getElementById(${JSON.stringify(id)}); return e.hidden ? null : e.innerText; })()`);
  const shot = async (name) => { if (SHOTS) for (const [n, v] of [['dieu-khien', control], ['chieu', stage]]) { try { fs.writeFileSync(path.join(SHOTS, `${name}-${n}.png`), (await v.webContents.capturePage()).toPNG()); } catch { /* cửa sổ bị thu nhỏ */ } } };
  const stop = async () => { for (const i of [...queue.list()]) queue.remove(i.qid); for (let i = 0; i < 3 && state.now; i++) { act({ name: 'skip' }); await until(() => !state.now, 1500); } await until(() => !state.now && !loaded(), 8000); await wait(300); };
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  stage.webContents.setAudioMuted(true);
  await tools.ensure(); await stop();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'karapc-doi-')), was = { ...settings };
  const make = async (name, long) => { const url = path.join(dir, name); await tools.runFfmpeg(['-f', 'lavfi', '-i', `testsrc2=size=640x360:rate=25:duration=${long}`, '-f', 'lavfi', '-i', `sine=frequency=330:duration=${long},tremolo=f=2:d=0.6`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', url]); return { type: 'file', url, title: name.slice(0, -4) }; };
  const sung = await make('Hạ Trắng.mp4', 60), beat = await make('Diễm Xưa Karaoke.mp4', 30), real = { ...splitter }, realPartner = { ...partner }, asking = () => { const x = {}; x.done = new Promise((ok, no) => Object.assign(x, { ok, no })); x.done.catch(() => {}); return x; };

  // 1. Bài có lời muốn tắt giọng ca sĩ: tách xong mới phát
  const w = t.wait = {}, done = new Map(), key = library.keyOf(sung); let job = null, percent = 0;
  const split = () => { done.set(key, { music: sung.url, voice: sung.url, notes: [[1, 0.5, 60], [2, 0.5, 62], [3, 0.5, 64]] }); job.ok(done.get(key)); job = null; };
  if (!process.argv.includes('--selftest-tach')) {
    Object.assign(splitter, { cached: (x) => done.get(x) || null, progress: () => (job ? percent : null), warm() {}, use() {}, lead() {}, cancel: () => { job?.no(new Error('Đã hủy tách giọng.')); job = null; }, get: () => (job ??= asking()).done });
    const card = async () => (await see('card'))?.replace(/\s+/g, ' ') || '', mustWait = async () => until(async () => /Đang tách lời, vui lòng chờ/.test(await card()), 8000);
    addSong({ ...sung, noVoice: true }); w.shown = await mustWait(); await wait(600); w.opening = await card(); percent = 40; await wait(800); w.card = await card(); w.panel = await inPanel(`document.getElementById('downloadText').textContent + ' | ' + document.getElementById('direct').textContent`); w.silent = status().state !== 'playing' && !loaded(); await shot('doi-tach');
    act({ name: 'toggle' }); act({ name: 'seek', time: 20 }); await wait(300); split();
    w.starts = await until(() => playing(), 10000); w.from = +status().time.toFixed(1); w.swapped = await until(() => onStage('__test.beat().on'), 5000); w.cleared = await see('card') === null && !state.download;
    // Đang phát mà bấm tắt giọng: dừng lại đợi, mới vào bài nên hát lại từ đầu
    await stop(); done.clear(); addSong(sung); await until(() => playing(2), 15000); w.round = state.round;
    act({ name: 'voice', level: 0.3 }); w.held = await mustWait() && await until(() => status().state === 'paused', 3000); const at = status().time; act({ name: 'toggle' }); act({ name: 'voice', level: 0 }); await wait(600); w.level = await onStage('__test.singer().level'); w.still = status().state === 'paused' && Math.abs(status().time - at) < 0.1; await shot('doi-giua-bai');
    split(); w.again = await until(() => playing(0.3) && status().time < at + 1 && loaded()?.beat, 8000); w.newRound = state.round > w.round; w.beat = await until(() => onStage('__test.beat().on'), 5000);
    // Giữa bài thì hát tiếp từ chỗ dừng
    await stop(); done.clear(); addSong(sung); await until(() => playing(0.3), 15000); act({ name: 'seek', time: 35 }); await until(() => playing(35.3), 8000); act({ name: 'voice', level: 0 }); await mustWait(); split(); w.middle = await until(() => playing(35.5) && loaded()?.beat, 8000) && status().time < 42;
    // Không muốn đợi, bộ tách bị lỗi, và bấm chuyển bài
    await stop(); done.clear(); addSong({ ...sung, noVoice: true }); await mustWait(); await until(() => inPanel(`document.getElementById('direct').textContent === 'Hát luôn, không tách'`), 3000); await inPanel(`document.getElementById('direct').click()`); w.skipWait = await until(() => playing() && !state.now.noVoice && !loaded().beat, 8000);
    await stop(); addSong({ ...sung, noVoice: true }); await mustWait(); job.no(new Error('Thử lỗi.')); job = null; w.failed = await until(() => playing() && /Thử lỗi/.test(state.message), 8000);
    await stop(); addSong({ ...sung, noVoice: true }); addSong(beat); await mustWait(); act({ name: 'skip' }); w.next = await until(() => playing() && state.now?.title === beat.title, 10000);
    // Bài trên mạng chưa tải: đợi tải, rồi đợi tách (chỉ khi có máy chủ mẫu)
    if (process.argv.some((x) => x.startsWith('--selftest-base='))) {
      await stop(); const seen = new Set(), watch = setInterval(async () => seen.add((await card().catch(() => '')).replace(/ \d+%.*| Quét.*/, '')), 200); addSong({ type: 'youtube', id: 'CCCCCCCCCCC', title: 'Hạ Trắng', noVoice: true });
      await until(() => job, 60000); await wait(700); const file = k.downloader.cached('CCCCCCCCCCC')?.file; job.ok({ music: file, voice: file, notes: [[1, 1, 60]] }); done.set(library.keyOf(state.now), { music: file, voice: file, notes: [[1, 1, 60]] }); job = null;
      w.online = await until(() => playing() && loaded()?.beat && !loaded().live, 15000); clearInterval(watch); w.steps = [...seen]; w.onlineOk = !!w.online && w.steps.some((x) => /Đang tải bài/.test(x)) && w.steps.some((x) => /Đang tách lời/.test(x));
    }
    w.ok = !!(w.onlineOk !== false && w.shown && /tách giọng|card đồ họa/.test(w.opening) && w.level === 0 && /40%|tách giọng \d+%/.test(w.card) && /Hạ Trắng/.test(w.card) && /tách (lời|giọng).*%.*Hát luôn/.test(w.panel) && w.silent && w.starts && w.from < 3 && w.swapped && w.cleared && w.held && w.still && w.again && w.newRound && w.beat && w.middle && w.skipWait && w.failed && w.next);
  } else {
    const from = Date.now(), seen = new Set(), watch = setInterval(async () => seen.add((await see('card').catch(() => ''))?.replace(/\s+/g, ' ')), 400);
    addSong({ ...(process.env.KARA_BAI ? { type: 'file', url: process.env.KARA_BAI, title: 'Bài thật' } : sung), noVoice: true }); await wait(3000); await shot('doi-tach-that');
    w.ok = !!await until(() => playing() && loaded()?.beat, 600000); w.seconds = +((Date.now() - from) / 1000).toFixed(1); w.from = status().time; clearInterval(watch); w.seen = [...seen]; w.swapped = await until(() => onStage('__test.beat().on'), 5000); w.notes = loaded()?.notes?.length;
  }
  await stop(); Object.assign(splitter, real);

  // 2. Bài karaoke mà bản đối chứng về muộn: giọng được thu tạm từ đầu dù không bật Thu âm, rồi chấm lại
  const m = t.makeup = {}; let want = asking(), found = null; Object.assign(settings, { scoring: true, autoGuide: true });
  Object.assign(partner, { cached: (x, kind) => (kind === 'not' ? found : realPartner.cached(x, kind)), text: () => '', get: (kind) => (kind === 'not' ? want.done : Promise.resolve(null)) });
  const answer = (notes) => { const r = notes ? { found: true, from: { id: 'x', title: 'Bản có lời' }, notes } : { found: false }; found = r; want.ok(r); want = asking(); };
  const mic = await inPanel('__test.frames()') > 0, notes = Array.from({ length: 28 }, (_, i) => [i + 0.5, 0.7, 60 + (i % 5)]);
  // Giả một người hát đúng cả bài: bản thu tạm trả về các khung giọng này, còn lúc chấm trực tiếp thì chỉ nghe được nửa sau.
  const fakeVoice = (right) => inPanel(`(() => { const r = [...__test.tapes.values()].at(-1), all = ${JSON.stringify(notes)}, frames = (from) => { const out = []; for (let t = from; t < 29; t += 0.04) { const n = all.find(([a, d]) => t >= a && t < a + d); out.push({ t, db: n ? -20 : -70, midi: n ? n[2] + ${right ? 0 : 3} : null, key: 0, dt: 0.04 }); } return out; }; r.tape.read = async (each) => { const f = frames(0); f.forEach(each); return f.length; }; frames(14).forEach((f) => __test.scorer().push(f)); })()`);
  const start = async () => { found = null; addSong(beat, { now: true }); return until(() => playing(0.5) && loaded()?.type === 'file', 15000); }, taped = () => inPanel('[...__test.tapes.entries()].map(([n, r]) => [n, r.tape.seconds()])');
  await start(); await wait(3000); m.taping = await taped(); m.hidden = !state.options.record && !recordings.active() && !recordings.list().length;
  if (mic && process.env.KARA_HAT) { // Có người hát thật: bản thu tạm phải khớp với những gì đo được lúc hát
    await until(() => status().time > 22, 30000);
    m.same = await inPanel(`(async () => { const r = [...__test.tapes.values()][0], notes = []; let run = null, n = 0; const close = () => { if (run && run.n >= 5) notes.push([run.t, run.n * 0.04, run.m]); run = null; };
      await r.tape.read((f) => { n++; if (f.midi === null || f.db < -50) return close(); if (run && Math.abs(f.midi - run.m) > 0.6) close(); run ??= { t: f.t, m: f.midi, n: 0 }; run.n++; }); close(); const s = __test.scorer().summary(null, 30, notes, 'kho', false); return { frames: n, notes: notes.length, right: s.right, total: s.total, lag: s.lag, note: s.parts.note, sung: s.sung }; })()`);
  }
  // Bản đối chứng về giữa bài: chấm lại cả đoạn đã hát, bản thu tạm bị bỏ ngay
  await fakeVoice(true); await wait(700); answer(notes);
  m.scored = await until(async () => (await inPanel('__test.tapes.size')) === 0, 5000); m.after = await inPanel('__test.scorer().summary(null, 30, null).sung');
  await stop(); library.board(0).forEach((s) => library.removeScore(s.n));
  // Hết bài mà bản đối chứng chưa về: đợi một lát rồi mới hiện điểm
  await start(); await fakeVoice(true); await wait(800); act({ name: 'seek', time: 27 }); m.asked = await until(async () => /Đang chấm điểm, vui lòng chờ/.test(await see('card') || ''), 12000); await shot('doi-cham'); await wait(500); m.quiet = await see('score') === null; answer(notes);
  m.shown = await until(async () => (await see('score')) !== null, 5000); await wait(3500); m.score = library.board(0)[0]?.score; m.card = (await see('score'))?.replace(/\s+/g, ' ').slice(0, 160); await stop(); library.board(0).forEach((s) => library.removeScore(s.n));
  // Đợi không được thì hiện điểm tạm, bản đối chứng về sau thì sửa lại điểm trong bảng, kể cả khi đang phát bài khác
  await start(); await fakeVoice(false); await wait(800); const song = want; act({ name: 'seek', time: 27 }); await until(async () => /Đang chấm điểm/.test(await see('card') || ''), 12000); await inPanel(`document.getElementById('direct').click()`);
  m.quick = await until(async () => (await see('score')) !== null, 3000); m.first = library.board(0)[0]?.score; m.kept = (await taped()).length; want = asking(); addSong(sung, { now: true }); await until(() => playing(0.5), 15000); song.ok({ found: true, from: { id: 'x', title: 'Bản có lời' }, notes });
  m.late = await until(() => /Đã chấm lại bài "Diễm Xưa Karaoke"/.test(state.message), 5000); m.second = library.board(0)[0]?.score; m.gone = await until(async () => (await taped()).length === 0, 2000);
  // Không có bản đối chứng nào: thôi thu tạm
  await start(); answer(null); m.none = await until(async () => (await taped()).length === 0, 3000);
  m.ok = !!(m.taping.length === 1 && (!mic || m.taping[0][1] > 1) && m.hidden && m.scored && Math.abs(m.after - 19.6) < 1.5 && m.asked && m.quiet && m.shown && m.score > 80 && /Đúng nốt 2\d\/2\d/.test(m.card) && m.quick && m.first > 0 && m.kept === 1 && m.late && m.second < m.first && m.gone && m.none && (!m.same || (m.same.notes > 10 && m.same.note > 0.9 && Math.abs(m.same.lag) < 0.09)));
  await stop(); library.board(0).forEach((s) => library.removeScore(s.n)); Object.assign(partner, realPartner); Object.assign(settings, was); fs.rmSync(dir, { recursive: true, force: true });
  if (inside) return w.ok && m.ok;
  results.finished = new Date().toISOString(); t.ok = w.ok && m.ok; k.save(); console.log(JSON.stringify(t, null, 1));
  return t.ok;
};
