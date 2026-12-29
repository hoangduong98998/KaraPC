// Tự kiểm tra việc học từ bản khác của bài: bài karaoke không lời được chấm từng nốt, thi hát chia theo lời nam, lời nữ.
// Chạy bằng Chay-thu.bat --selftest-4 (tìm bài thật trên YouTube). KARA_SONGCA, KARA_MOTGIONG: dùng hai file có sẵn thay cho bài thật.
const fs = require('fs'), path = require('path');
const SHOTS = process.env.KARA_SHOT;

module.exports = async function run(k) {
  const { win, state, results, stage, control, library, partner, duel, search, act, addSong, status, loaded, settings, wait } = k, t = results.tests;
  const until = async (fn, ms) => { const from = Date.now(); while (Date.now() - from < ms) { if (await fn()) return +((Date.now() - from) / 1000).toFixed(1) || 0.1; await wait(50); } return false; };
  const playing = (after = 0.5) => status().state === 'playing' && status().time > after;
  const inPanel = (code) => control.webContents.executeJavaScript(code), onStage = (code) => stage.webContents.executeJavaScript(code);
  const shot = async (name) => { if (SHOTS) for (const [n, v] of [['dieu-khien', control], ['chieu', stage]]) { try { fs.writeFileSync(path.join(SHOTS, `${name}-${n}.png`), (await v.webContents.capturePage()).toPNG()); } catch { (t.missing ??= []).push(`${name}-${n}${win.isMinimized() ? ' (cửa sổ bị thu nhỏ)' : ''}`); } } };
  const see = (id) => onStage(`(() => { const e = document.getElementById(${JSON.stringify(id)}); return e.hidden ? null : e.innerText; })()`), text = (id) => inPanel(`document.getElementById(${JSON.stringify(id)}).textContent`);
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  stage.webContents.setAudioMuted(true);
  t.selftest = 4; settings.autoGuide = true;
  const file = (env, title) => process.env[env] && { type: 'file', url: process.env[env], title, duration: 130 };
  const find = async (q, ok) => { const s = (await search(q, 'karaoke')).find((x) => x.duration > 150 && x.duration < 420 && /karaoke/i.test(x.title) && ok(x.title)); if (!s) throw new Error(`Không tìm được bài: ${q}`); return { ...s, type: 'youtube' }; };
  const forgetOld = (song) => { for (const kind of ['not', 'loi', 'chu']) partner.forget(library.keyOf(song), kind); };

  // 1. Bài karaoke không lời: tự tìm bản có ca sĩ, rồi có nốt để chấm và thanh nốt
  const one = file('KARA_MOTGIONG', 'Bài mẫu karaoke tone nam') || await find('nàng thơ', (x) => !/song ca/i.test(x)), g = t.guide = { title: one.title }; forgetOld(one);
  addSong(one, { now: true });
  g.opened = await until(() => playing(1), 90000);
  g.says = []; const listen = setInterval(async () => { const x = await text('guideNote').catch(() => ''); if (x && g.says.at(-1) !== x) g.says.push(x); }, 200);
  g.seconds = await until(() => loaded()?.notes?.length || partner.cached(library.keyOf(one), 'not'), 400000); await wait(1200);
  clearInterval(listen);
  g.notes = loaded()?.notes?.length || 0; g.loose = loaded()?.loose; g.text = await text('guideNote'); g.lane = await onStage('__test.lane()');
  g.panel = await inPanel('__test.melody()?.length || 0');
  if (g.notes) {
    act({ name: 'seek', time: loaded().notes[0][0] + 3 }); await until(() => playing(loaded().notes[0][0] + 4), 9000); await wait(1500); await shot('khong-loi');
    // Hát theo các nốt đó nhưng trễ nửa nhịp: vẫn phải được điểm cao, vì hai bản không trùng nhau tuyệt đối.
    g.sung = await inPanel(`(() => { const s = __test.scorer(), notes = __test.melody(); let n = 0; for (let t = 0; t < ${status().duration - 3}; t += 0.04) { const at = notes.find(([a, long]) => t - 0.3 >= a && t - 0.3 < a + long); s.push({ t, db: at ? -20 - (Math.floor(t) % 4) * 3 : -70, midi: at ? at[2] : null, key: 0 }); if (at) n++; } return n; })()`);
    act({ name: 'seek', time: status().duration - 1.5 });
    g.card = await until(() => see('score'), 15000); g.score = t.score?.score; g.right = t.score && `${t.score.right}/${t.score.notes}`;
  }
  g.ok = !!(g.opened && g.notes > 30 && g.loose && g.lane.shown && g.panel === g.notes && g.card && g.score > 75);
  act({ name: 'skip' }); await until(() => !state.now, 5000);

  // 2 và 3. Thi hát chung một bài: bài song ca chia theo màu chữ, bài một giọng chia theo bản song ca hoặc từng câu
  const pair = file('KARA_SONGCA', 'Bài mẫu karaoke song ca') || await find('gõ cửa trái tim song ca', (x) => /song ca|nam nữ/i.test(x));
  for (const [name, song] of [['duet', pair], ['alone', one]]) {
    const d = t[name] = { title: song.title }; forgetOld(song);
    await inPanel(`(() => { document.getElementById('tab-duel').click(); document.getElementById('duelA').value = 'Lan'; document.getElementById('duelB').value = 'Minh'; document.querySelector('#duelKind [data-kind=chung]').click(); })()`);
    d.labels = [await text('labelA'), await text('labelB')];
    await inPanel(`document.querySelector('#duelForm .primary').click()`); await until(() => duel.on(), 3000);
    addSong(song, { now: true });
    d.opened = await until(() => playing(1), 90000);
    d.first = await until(() => duel.view()?.plan, 5000) && duel.view().how; d.waiting = await text('planNote');
    d.seconds = await until(() => partner.cached(library.keyOf(song), 'loi'), 400000); await wait(800);
    const v = duel.view(), r = partner.cached(library.keyOf(song), 'loi'); d.how = v?.how; d.from = v?.from; d.turns = v?.plan?.length; d.plan = v?.plan?.slice(0, 12); d.note = await text('planNote'); d.lines = r?.lines?.length; d.who = r?.lines?.map((l) => l.who).join('');
    const change = v?.plan?.find(([at], i) => i > 1 && at > 10); // tới một chỗ đổi lượt để xem màn hình
    if (change) { act({ name: 'seek', time: change[0] - 1.6 }); await until(() => playing(change[0] - 1), 8000); d.before = await see('turn'); await until(() => playing(change[0] + 0.4), 8000); d.after = await see('turn'); await shot(name === 'duet' ? 'song-ca' : 'mot-giong'); }
    const was = JSON.stringify(duel.view()?.plan); await inPanel(`document.getElementById('duelSwap').click()`); d.swapped = await until(() => JSON.stringify(duel.view()?.plan) !== was, 3000);
    d.ok = !!(d.opened && d.first && d.seconds && d.turns > 3 && d.swapped && (name === 'duet' ? ['mau', 'songca'].includes(d.how) : ['cau', 'songca', 'mau'].includes(d.how)));
    await inPanel(`document.getElementById('duelStop').click()`); await until(() => !duel.on(), 3000);
    act({ name: 'skip' }); await until(() => !state.now, 5000);
  }
  results.finished = new Date().toISOString();
  t.ok = !!(g.ok && t.duet.ok && t.alone.ok);
  k.save();
  console.log(JSON.stringify(t, null, 1));
  return t.ok;
};
