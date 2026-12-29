// Tự kiểm tra tách giọng, chấm từng nốt, thu âm và thi hát. Chạy bằng Chay-thu.bat --selftest-3
// KARA_CASI: file video có ca sĩ hát, để trống thì tìm một bản nhạc có ca sĩ trên YouTube.
const fs = require('fs'), path = require('path');
const SHOTS = process.env.KARA_SHOT, SINGER = process.env.KARA_CASI || '';

module.exports = async function run(k) {
  const { win, state, results, queue, stage, control, downloader, library, splitter, recordings, duel, search, act, addSong, status, loaded, settings, wait } = k, t = results.tests;
  const until = async (fn, ms) => { const from = Date.now(); while (Date.now() - from < ms) { if (await fn()) return +((Date.now() - from) / 1000).toFixed(1) || 0.1; await wait(50); } return false; };
  const playing = (after = 0.5) => status().state === 'playing' && status().time > after;
  const inPanel = (code) => control.webContents.executeJavaScript(code), onStage = (code) => stage.webContents.executeJavaScript(code);
  const shot = async (name) => { if (SHOTS) for (const [n, v] of [['dieu-khien', control], ['chieu', stage]]) { try { fs.writeFileSync(path.join(SHOTS, `${name}-${n}.png`), (await v.webContents.capturePage()).toPNG()); } catch { (t.missing ??= []).push(`${name}-${n}${win.isMinimized() ? ' (cửa sổ bị thu nhỏ)' : ''}`); } } };
  const see = (id) => onStage(`(() => { const e = document.getElementById(${JSON.stringify(id)}); return e.hidden ? null : e.innerText; })()`);
  const press = (selector) => inPanel(`document.querySelector(${JSON.stringify(selector)}).click()`);
  // Hát theo đúng các nốt của ca sĩ, khi không có giọng thật vào micro.
  const singAlong = (from, to, who = 'scorer()') => inPanel(`(() => { const s = __test.${who}, notes = __test.melody(); if (!s || !notes) return 0; let n = 0; for (let t = ${from}; t < ${to}; t += 0.04) { const at = notes.find(([a, long]) => t - 0.1 >= a && t - 0.1 < a + long); s.push({ t, db: at ? -20 - (Math.floor(t) % 4) * 3 : -70, midi: at ? at[2] : null, key: 0 }); if (at) n++; } return n; })()`);
  // KARA_HAT=1: micro giả phát giọng thật của chính bài đó. Tìm xem giọng đang ở giây nào rồi tua bài cho khớp.
  const real = !!process.env.KARA_HAT;
  const lineUp = async () => {
    const heard = await inPanel(`(async () => { const s = __test.scorer(), push = s.push, list = []; s.push = (f) => { if (f.midi) list.push([f.t, f.midi]); return push(f); }; await new Promise((r) => setTimeout(r, 20000)); s.push = push; return list; })()`);
    const notes = loaded().notes, at = (t) => notes.find(([a, long]) => t >= a && t < a + long); let best = [0, 0];
    for (let o = -200; o < 200; o += 0.04) { let n = 0; for (const [t, m] of heard) { const x = at(t + o); if (x && Math.abs(x[2] - m) < 0.6) n++; } if (n > best[0]) best = [n, o]; }
    await wait(700); // tính ở trên mất vài giây, chờ biết lại bài đang ở giây nào
    act({ name: 'seek', time: status().time + best[1] }); await wait(800);
    return { frames: heard.length, match: +(best[0] / heard.length).toFixed(2), moved: +best[1].toFixed(2) };
  };
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  if (!process.env.KARA_LOA) stage.webContents.setAudioMuted(true); // KARA_LOA=1: để loa kêu, khi cần đo tiếng ra loa
  t.selftest = 3;
  settings.voiceLevel = 0;
  const yours = new Set(recordings.list().map((r) => r.id)), made = () => recordings.list().find((r) => !yours.has(r.id)); // không đụng vào bản thu của bạn

  // 1. Bài có ca sĩ: bật thu âm, hát, rồi tắt giọng ca sĩ giữa bài
  let song;
  if (SINGER) song = { type: 'file', url: SINGER, title: 'Bài có ca sĩ' };
  else { const found = await search('khánh ly diễm xưa'); song = found.find((s) => s.duration > 120 && s.duration < 400 && !/karaoke|beat|nhạc nền|liveshow/i.test(s.title)); if (!song) throw new Error('Không tìm được bài có ca sĩ.'); song = { ...song, type: 'youtube' }; }
  const key = library.keyOf(song), split = t.split = { title: song.title, readyBefore: splitter.ready() };
  await inPanel('kara.options({ record: true })');
  addSong(song, { now: true });
  split.opened = await until(() => playing(1), 90000);
  split.button = await until(() => inPanel('!document.getElementById("voiceBox").hidden'), 3000);
  // Bấm ở giữa bài: trình duyệt cần cả đầu file lẫn chỗ đang hát, nên bấm ngay đầu bài thì không thấy được chỗ phải chờ lâu.
  const middle = Math.round(status().duration * 0.4); act({ name: 'seek', time: middle }); split.pressedAt = await until(() => playing(middle + 0.5), 15000) && Math.round(status().time);
  await press('#voice [data-voice="0.3"]'); await wait(200); split.soft = await onStage('__test.singer().level'); // chưa tách xong mà đổi mức thì màn hình chiếu vẫn phải biết
  await press('#voice [data-voice="0"]');
  await wait(1500); await shot('dang-tach');
  split.note = await inPanel('document.getElementById("voiceNote").textContent');
  const watch = setInterval(() => { const p = splitter.progress(key); if (p !== null) split.percent = p; if (state.setup) split.setup = state.setup; }, 300);
  split.recordFrom = await until(() => inPanel('__test.recorder.source()'), 5000) && await inPanel('__test.recorder.source()'); // có local_echo=false là loa bị tắt trong lúc thu
  const loads = await onStage('performance.now()'), askedAt = Date.now(); let last = 0, back = 0; const ahead = setInterval(() => { const now = status().time; if (now < last - 0.3) back++; last = now; }, 100);
  split.seconds = await until(() => loaded()?.beat || !state.now?.noVoice, 900000); // tách xong đoạn đang hát
  let steady = 0; split.swapped = await until(async () => (steady = await onStage('__test.beat().on') ? steady + 1 : 0) > 15, 60000); split.early = await onStage('__test.beat()'); // tiếng đã đổi, hình chạy tiếp
  split.reloaded = await onStage('performance.now()') < loads || back > 0; clearInterval(ahead);
  act({ name: 'seek', time: 5 }); // về đầu bài để bài không hết trước khi tách xong
  await until(() => splitter.cached(key) && loaded()?.notes?.length || !state.now?.noVoice, 900000); split.all = +((Date.now() - askedAt) / 1000).toFixed(1); // tách xong cả bài
  clearInterval(watch);
  split.message = state.message; split.engine = settings.splitWith;
  split.notes = loaded()?.notes?.length || 0;
  await wait(1500);
  split.lane = await onStage('__test.lane()');
  split.off = { ...await onStage('__test.singer()'), beat: await onStage('__test.beat()') };
  await press('#voice [data-voice="0.3"]');
  await wait(2500);
  split.quiet = await onStage('__test.singer()');
  act({ name: 'key', value: 2 }); await wait(2500);
  split.shifted = await onStage('({ ...__test.singer(), direct: __test.nodes().direct?.gain.value })');
  act({ name: 'key', value: 0 }); await press('#voice [data-voice="0"]');
  // Tới một đoạn đang hát để xem thanh nốt
  const first = loaded()?.notes?.find((n) => n[0] > 10)?.[0] || 10;
  act({ name: 'seek', time: first + 2 }); await until(() => playing(first + 2.5), 8000);
  await wait(real ? 12000 : 3000); await shot('thanh-not');
  split.ok = !!(split.opened && split.soft === 0.3 && split.off.level === 0 && split.recordFrom && !/local_echo=false/.test(split.recordFrom) && split.button && split.swapped && split.early.on && split.early.video === 0 && split.early.volume > 0.5 && !split.reloaded && split.notes > 20 && split.lane.shown && !split.off.playing && split.off.beat.on && Math.abs(split.off.beat.off) < 0.08 && split.quiet.playing && Math.abs(split.quiet.off) < 0.1 && split.shifted.playing);

  // 2. Chấm từng nốt, hết bài thì có điểm và bản thu
  const long = status().duration;
  if (real) {
    split.lineUp = await lineUp(); await wait(3000); await shot('hat-that'); split.stillOff = (await lineUp()).moved; await wait(1000);
    // Chấm riêng đoạn đã khớp, từ đây tới gần hết bài
    const from = status().time, { compare } = await import('../lib/melody.mjs');
    await inPanel(`(() => { const s = __test.scorer(), push = s.push; window.__heard = []; s.push = (f) => { if (f.midi) __heard.push({ t: f.t, midi: f.midi, key: f.key }); return push(f); }; })()`);
    await until(() => status().time > long - 5 || status().state !== 'playing', 120000);
    const heard = await inPanel('__heard'), r = compare(loaded().notes.filter((n) => n[0] > from + 0.5), heard, long - 5);
    split.clean = { from: Math.round(from), hit: +r.hit.toFixed(2), sung: +r.sung.toFixed(2), right: r.right, notes: r.total, lag: r.lag };
  }
  else split.sung = await singAlong(0, long - 5);
  const note = t.note = { live: await until(() => inPanel('/Đúng \\d+\\/\\d+ nốt/.test(document.getElementById("liveNote").textContent)'), 25000), text: await inPanel('document.getElementById("liveNote").textContent') };
  if (!real) await wait(18000); // bản thu cần đủ dài
  if (!real) act({ name: 'seek', time: long - 1.5 });
  note.card = await until(() => see('score'), 15000);
  await wait(3500); await shot('diem-tung-not');
  note.parts = await onStage('document.querySelector("#score .parts").innerText'); note.score = t.score?.score; note.detail = t.score && { right: t.score.right, notes: t.score.notes, parts: t.score.parts };
  note.ok = !!(note.live && note.card && /Đúng nốt/i.test(note.parts) && (real || (note.score > 80 && note.detail?.right <= note.detail?.notes)));

  const rec = t.record = {};
  rec.listed = await until(made, 8000);
  const one = made() || {}; Object.assign(rec, { seconds: one.seconds, score: one.score, gain: recordings.open(one.id)?.gain });
  if (one.id) {
    await press('#tab-record'); await inPanel(`document.querySelector('#recordings .text').click()`); await wait(300);
    await inPanel(`[...document.querySelectorAll('#recordings button')].find((b) => b.textContent === 'Nghe').click()`);
    rec.plays = await until(() => inPanel(`[...document.querySelectorAll('#recordings button')].some((b) => b.textContent === 'Dừng')`), 8000);
    await inPanel(`document.querySelector('#recordings .primary').click()`);
    rec.saved = await until(() => made()?.saved, 30000); rec.name = made()?.saved;
    rec.qr = await until(() => inPanel(`!!document.querySelector('#recordings .qr svg')`), 3000);
    await shot('ban-thu');
    const file = path.join(recordings.folder, rec.name || ''), { code } = await recordings.mix(one.id, { voice: 1, music: 1, lag: 0.12 });
    const r = await fetch(`http://127.0.0.1:${state.phone.port}/thu/${code}`), body = await r.arrayBuffer(), bad = await fetch(`http://127.0.0.1:${state.phone.port}/thu/khong-co`);
    rec.phone = r.status === 200 && body.byteLength === fs.statSync(file).size && bad.status === 404; rec.bytes = body.byteLength;
    if (rec.name) fs.rmSync(file, { force: true });
    recordings.remove(one.id); // dọn file của bài thử
    rec.ok = !!(rec.seconds >= 15 && rec.plays && rec.saved && rec.qr && rec.phone && rec.bytes > 100000);
  }
  await inPanel('kara.options({ record: false })');

  // 3. Thi hát chung một bài: đổi lượt, bình chọn, kết quả
  const game = t.duel = {};
  await press('#tab-duel');
  await inPanel(`(() => { document.getElementById('duelA').value = 'Lan'; document.getElementById('duelB').value = 'Minh'; document.querySelector('#duelKind [data-kind=chung]').click(); document.querySelector('#duelForm .primary').click(); })()`);
  game.started = await until(() => duel.on(), 3000);
  addSong({ ...song, noVoice: true }, { now: true });
  game.playing = await until(() => playing(0.5) && loaded()?.voice, 60000);
  game.plan = await until(() => duel.view()?.plan, 5000) && duel.view().plan;
  const cut = game.plan?.[1]?.[0] || 30;
  act({ name: 'seek', time: cut - 2.5 }); await until(() => playing(cut - 2), 8000);
  game.before = await see('turn'); await shot('thi-sap-doi');
  await until(() => playing(cut + 0.4), 8000); await wait(300);
  game.after = await see('turn'); game.pill = await see('duel');
  const vote = (who, side) => fetch(`http://127.0.0.1:${state.phone.port}/api/act`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kara': settings.token }, body: JSON.stringify({ name: 'vote', who, side }) });
  await vote('m1', 1); await vote('m2', 1); await vote('m2', 0); await vote('m3', 1);
  game.votes = duel.view()?.votes;
  if (real) { act({ name: 'seek', time: Math.max(2, cut - 14) }); await until(() => playing(cut + 14), 60000); }
  else await inPanel(`(() => { const notes = __test.melody(), [a, b] = __test.sides(); for (let t = 0; t < ${status().duration - 5}; t += 0.04) { const who = __test.sideAt(t), at = notes.find(([x, long]) => t - 0.1 >= x && t - 0.1 < x + long); [a, b][who].push({ t, db: at ? -20 - (Math.floor(t) % 4) * 3 : -70, midi: at ? at[2] + (who ? (Math.floor(t) % 3 ? 0 : 1.6) : 0) : null, key: 0 }); __test.scorer().push({ t, db: at ? -20 : -70, midi: at ? at[2] : null, key: 0 }); } })()`);
  await wait(1500); await shot('thi-hat'); game.live = await see('duel'); game.panel = await inPanel('document.getElementById("duelTurn").textContent');
  act({ name: 'seek', time: status().duration - 1.5 });
  game.final = await until(() => see('final'), 15000);
  await wait(1500); game.text = await see('final'); await shot('thi-ket-qua');
  game.board = state.board.map((x) => [x.by, x.score]); game.over = !duel.on();
  game.ok = !!(game.started && game.playing && game.plan?.length >= 2 && /chuẩn bị/.test(game.before || '') && /Tới lượt Minh/.test(game.after || '') && game.votes?.join() === '1,2' && /^(Lan|Minh) đang hát/.test(game.panel) && game.final && /thắng|hòa/.test(game.text || '') && game.over);
  act({ name: 'skip' });

  // 4. Thi hát mỗi bên một bài: hai bài nối nhau trong hàng chờ, có điểm từng bài rồi mới tới kết quả
  const turns = t.turns = {};
  await until(() => !state.now, 3000);
  await inPanel(`(() => { document.getElementById('duelA').value = 'Lan'; document.getElementById('duelB').value = 'Minh'; document.querySelector('#duelKind [data-kind=bai]').click(); document.querySelector('#duelForm .primary').click(); })()`);
  await until(() => duel.on(), 3000);
  addSong({ ...song, noVoice: true }); addSong({ ...song, noVoice: true });
  for (const who of ['Lan', 'Minh']) {
    const one = turns[who] = { playing: await until(() => playing(0.5) && loaded()?.voice && duel.names()[duel.side()] === who, 60000), info: await see('info') };
    await until(() => inPanel('!!__test.melody() && !!__test.scorer()'), 5000);
    await singAlong(0, status().duration - 5); await wait(1200);
    act({ name: 'seek', time: status().duration - 1.5 });
    one.card = await until(() => see('score'), 15000);
    one.pill = await see('duel');
  }
  turns.final = await until(() => see('final'), 25000);
  await wait(1200); turns.text = await see('final'); await shot('thi-moi-ben'); turns.board = state.board.slice(0, 3).map((x) => [x.by, x.score]);
  turns.ok = !!(turns.Lan.playing && turns.Lan.card && turns.Minh.playing && turns.Minh.card && turns.final && /thắng|hòa/i.test(turns.text || '') && !duel.on());
  act({ name: 'skip' });

  results.finished = new Date().toISOString();
  t.ok = !!(split.ok && note.ok && t.record.ok && game.ok && turns.ok);
  k.save();
  console.log(JSON.stringify(t, null, 1));
  return t.ok;
};
