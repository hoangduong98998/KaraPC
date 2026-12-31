// Tự kiểm tra toàn bộ phần mềm, luôn tắt tiếng. Chạy bằng Chay-thu.bat --selftest (dùng YouTube thật)
// hoặc --selftest-base=<địa chỉ> (video mẫu v.mp4 và a.mp4, không cần mạng).
const fs = require('fs');
const path = require('path');
const BASE = (process.argv.find((a) => a.startsWith('--selftest-base=')) || '').slice(16);
const SHOTS = process.env.KARA_SHOT;
const QUERY = 'diễm xưa karaoke', MORE = ['hạ trắng karaoke', 'cát bụi karaoke', 'biển nhớ karaoke', 'một cõi đi về karaoke']; // thử từ khác khi các bài tìm được đều đã tải

// KARA_GIA: danh sách bài mẫu có sẵn trên máy, dùng cho --selftest-4 khi không có mạng.
const GIA = process.env.KARA_GIA ? JSON.parse(fs.readFileSync(process.env.KARA_GIA, 'utf8')) : null;
const fake = !!BASE;
const SONGS = [['AAAAAAAAAAA', 'Diễm Xưa Karaoke Tone Nam'], ['BBBBBBBBBBB', 'Cát Bụi Karaoke Tone Nữ | Beat Chuẩn Có Bè Phối Mới Rất Dễ Hát Cho Mọi Người'], ['CCCCCCCCCCC', 'Hạ Trắng Karaoke']]
  .map(([id, title]) => ({ id, title, channel: 'Kênh mẫu', duration: 90 }));
let asked = 0;
async function fakeResolve(id) {
  await new Promise((r) => setTimeout(r, 300));
  if (++asked === 1 && process.argv.includes('--selftest-chan')) throw new Error('[youtube] Sign in to confirm you are not a bot');
  const size = async (f) => +(await fetch(`${BASE}/${f}`, { method: 'HEAD' })).headers.get('content-length');
  const one = async (f, ext, codec) => ({ url: `${BASE}/${f}`, protocol: 'https', ext, filesize: await size(f), http_headers: {}, ...codec });
  return { id, title: SONGS.find((s) => s.id === id)?.title || id, duration: 90, requested_formats: [await one('v.mp4', 'mp4', { vcodec: 'avc1.42C01F' }), await one('a.mp4', 'm4a', { acodec: 'mp4a.40.2' })] };
}

async function run(k) {
  if (process.argv.includes('--selftest-3')) return require('./tu-kiem-tra-3')(k);
  if (process.argv.includes('--selftest-4')) return require('./tu-kiem-tra-4')(k);
  if (process.argv.includes('--selftest-5')) return require('./tu-kiem-tra-5')(k);
  if (process.argv.includes('--selftest-7')) return require('./tu-kiem-tra-7')(k);
  if (process.argv.includes('--selftest-8')) return require('./tu-kiem-tra-8')(k);
  if (process.argv.includes('--selftest-6')) return require('./tu-kiem-tra-6')(k);
  if (process.argv.includes('--selftest-9')) return require('./tu-kiem-tra-9')(k);
  const { state, results, queue, stage, control, downloader, search, act, setMode, official, status, wait } = k;
  const t = results.tests, until = async (fn, ms) => { const from = Date.now(); while (Date.now() - from < ms) { if (await fn()) return +((Date.now() - from) / 1000).toFixed(1) || 0.1; await wait(50); } return false; };
  const playing = (after = 0.5) => status().state === 'playing' && status().time > after;
  // Cửa sổ bị che kín thì không chụp được, bỏ qua ảnh đó.
  const shot = async (name) => { if (SHOTS) for (const [n, v] of [['dieu-khien', control], ['chieu', stage]]) { try { fs.writeFileSync(path.join(SHOTS, `${name}-${n}.png`), (await v.webContents.capturePage()).toPNG()); } catch { (t.missing ??= []).push(`${name}-${n}${k.win.isMinimized() ? ' (cửa sổ bị thu nhỏ)' : ''}`); } } };
  // Đọc dòng chữ đè trên hình và kiểm tra không có gì che nó.
  const overlay = () => stage.webContents.executeJavaScript(`(() => {
    const box = document.getElementById('info'), r = box.getBoundingClientRect();
    box.style.pointerEvents = 'auto'; const top = document.elementFromPoint(r.width / 2, 6); box.style.pointerEvents = '';
    return { hidden: box.hidden, onTop: box.contains(top), top: r.top, now: document.querySelector('#now b').textContent, next: document.getElementById('next').hidden ? null : document.querySelector('#next b').textContent };
  })()`);
  // Khung hình ở bảng điều khiển có giống hình đang chiếu không: so màu của lưới 16×9 ô, và đếm số hình mỗi giây.
  const mirrorCheck = async () => {
    const shown = await until(() => control.webContents.executeJavaScript(`!document.getElementById('mirror').hidden && document.getElementById('mirror').videoWidth > 0`), 8000);
    const grid = (img) => { const { width, height } = img.getSize(), px = img.toBitmap(), g = []; for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) { const i = (Math.floor((y + 0.5) * height / 9) * width + Math.floor((x + 0.5) * width / 16)) * 4; g.push(px[i + 2], px[i + 1], px[i]); } return g; };
    const drops = () => stage.webContents.executeJavaScript(`(({ totalVideoFrames: n, droppedVideoFrames: d }) => [n, d])(document.getElementById('file').getVideoPlaybackQuality())`);
    const real = grid(await stage.webContents.capturePage()), before = await drops();
    const copy = await control.webContents.executeJavaScript(`(async () => {
      const v = document.getElementById('mirror'), c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      const x = c.getContext('2d'); x.drawImage(v, 0, 0); const g = [];
      for (let j = 0; j < 9; j++) for (let i = 0; i < 16; i++) g.push(...x.getImageData(Math.floor((i + 0.5) * c.width / 16), Math.floor((j + 0.5) * c.height / 9), 1, 1).data.slice(0, 3));
      const n = v.getVideoPlaybackQuality().totalVideoFrames; await new Promise((r) => setTimeout(r, 2000));
      return { g, size: v.videoWidth + 'x' + v.videoHeight, fps: Math.round((v.getVideoPlaybackQuality().totalVideoFrames - n) / 2) };
    })()`);
    const after = await drops();
    return { shown, size: copy.size, fps: copy.fps, stageFrames: after[0] - before[0], stageDropped: after[1] - before[1], difference: Math.round(copy.g.reduce((a, v, i) => a + Math.abs(v - real[i]), 0) / real.length) };
  };
  stage.webContents.setAudioMuted(true);
  t.selftest = true;

  // 0. Chưa hát gì: video nền tự chạy, không có tiếng. Gõ vài chữ thì có gợi ý.
  const wallTest = () => stage.webContents.executeJavaScript('__test.wall()');
  if (!fake && k.settings.wall) { t.wallIdle = { seconds: await until(async () => (await wallTest()).shown, 300000), ...await wallTest() }; await shot('man-hinh-cho'); }
  await control.webContents.executeJavaScript(`(() => { const q = document.getElementById('query'); q.value = 'diem xua'; q.dispatchEvent(new Event('input')); })()`);
  t.suggest = { seconds: await until(() => control.webContents.executeJavaScript('document.querySelectorAll("#suggest li").length > 0'), 6000), list: await control.webContents.executeJavaScript('[...document.querySelectorAll("#suggest li span")].map((e) => e.textContent)') };
  await wait(300); await shot('goi-y');
  await control.webContents.executeJavaScript('document.getElementById("wipe").click()');

  // 1. Tìm bài
  if (fake) k.shelf.remove(SONGS.map((s) => s.id)); // chỉ xóa bài mẫu, vì đây có thể là máy có kho bài thật
  let from = Date.now();
  const found = await search(QUERY);
  t.search = { count: found.length, seconds: +((Date.now() - from) / 1000).toFixed(1), first: found[0]?.title };
  const usable = (list) => list.filter((s) => s.duration > 60 && s.duration < 420 && !downloader.cached(s.id));
  let fresh = usable(found);
  for (const q of MORE) if (fresh.length < 2) fresh = usable(await search(q));
  if (fresh.length < 2) throw new Error('Các bài tìm được đều đã tải sẵn nên chưa thử được.');
  const [a, b] = fresh;
  k.save();

  // 2. Bài đầu phát ngay trong lúc tải, bài hai vào hàng chờ và tự tải
  from = Date.now();
  act({ name: 'add', song: a });
  act({ name: 'add', song: b, by: 'Lan' });
  await wait(500); await shot('dang-mo');
  const heard = await until(() => playing(0.3), 60000);
  t.firstSong = { seconds: heard, stillDownloading: downloader.progress(a.id) !== null, percent: downloader.progress(a.id), full: !!state.now?.full, message: state.message };
  t.overlayFile = await overlay();
  await wait(700); await shot('dang-hat');
  if (t.wallIdle) { const w = await wallTest(); t.wallIdle.stopped = !w.shown && w.state !== 1; t.wallIdle.at = Math.round(w.time); }

  // 3. Tua, đổi màn hình, đổi tông
  const target = Math.min(60, status().duration * 0.3);
  act({ name: 'seek', time: target });
  t.seek = { to: target, seconds: await until(() => playing(target + 0.3), 20000) };
  const runs = [];
  for (const m of ['extend', 'single']) {
    await setMode(m, 'tự kiểm tra'); runs.push(t.switchScreen);
    if (m === 'extend') { t.mirror = await mirrorCheck(); await shot('chieu'); }
  }
  t.mirror.off = await control.webContents.executeJavaScript(`document.getElementById('mirror').hidden && !document.getElementById('mirror').srcObject`);
  t.selftestSwitches = runs;
  delete t.key;
  act({ name: 'key', value: 3 });
  await until(() => t.key, 8000);
  const before = status().time; await wait(1500);
  t.keyPlaying = status().time - before > 0.8;
  if (process.argv.includes('--selftest-tone')) t.tone = await stage.webContents.executeJavaScript(`(async () => {
    const { detectPitch } = await import('/lib/pitch.mjs');
    const { audio, stretch, direct } = __test.nodes(), n = audio.createAnalyser(); n.fftSize = 4096; stretch.connect(n);
    await new Promise((r) => setTimeout(r, 400)); const d = new Float32Array(4096); n.getFloatTimeDomainData(d); stretch.disconnect(n);
    return { shifted: detectPitch(d, audio.sampleRate), directGain: direct.gain.value };
  })()`);

  // 4. Hàng chờ tải sẵn, rồi chuyển bài
  t.preload = { seconds: await until(() => downloader.cached(b.id), 120000), size: +(downloader.list().find((v) => v.id === b.id)?.bytes / 1e6).toFixed(1) };
  await shot('hang-cho');
  from = Date.now();
  act({ name: 'skip' });
  t.nextSong = { seconds: await until(() => state.now?.id === b.id && playing(0.2), 20000), fromFile: t.open.kind, key: state.key };

  // 5. Chấm điểm. Không có người hát nên tự đưa nốt hợp nhạc vào bộ chấm, trừ khi KARA_HAT=1 (micro giả phát giọng hát thật).
  const inPanel = (code) => control.webContents.executeJavaScript(code), onStage = (code) => stage.webContents.executeJavaScript(code);
  t.score = null;
  const music = { heard: await until(() => inPanel('!!__test.harmony()'), 40000) };
  if (process.env.KARA_HAT) await wait(15000); else await inPanel(`(() => {
    const s = __test.scorer(), h = __test.harmony(), tones = (t) => [...Array(12).keys()].filter((k) => h && h.chord[Math.floor(t)] & h.scale[Math.floor(t)] & (1 << k));
    for (let t = 0; t < 60; t += 0.04) { const n = Math.floor(t / 1.2), on = t % 1.2 < 1, fit = tones(n * 1.2 + 0.5); s.push({ t, db: on ? -22 - (n % 4) * 3 : -65, midi: on ? 60 + (fit[n % fit.length] ?? 0) + (h ? h.tuning / 100 : 0) : null, key: 0 }); }
  })()`);
  music.live = await until(() => onStage('!document.getElementById("live").hidden'), process.env.KARA_HAT ? 20000 : 5000);
  // Tắt "Hiện điểm trực tiếp khi hát": điểm trên màn hình chiếu mất và không hiện lại, cuối bài vẫn có thẻ điểm.
  const hidden = () => onStage('document.getElementById("live").hidden'); await inPanel('kara.options({ liveScore: false })'); music.hides = await until(hidden, 3000); await wait(2500); music.hides = music.hides && await hidden();
  await shot('dang-cham');
  // Micro vẫn phải được đo đều khi cửa sổ điều khiển bị thu nhỏ.
  const rate = async () => { const n = await inPanel('__test.frames()'); await wait(2000); return Math.round((await inPanel('__test.frames()') - n) / 2); };
  music.framesPerSecond = await rate();
  if (music.framesPerSecond) { k.win.minimize(); await wait(500); music.framesMinimized = await rate(); k.win.restore(); await wait(500); }
  Object.assign(music, await inPanel('(({ sung, notes, gate, leak }) => ({ sung: Math.round(sung), notes, gate, leak }))(__test.scorer().summary(__test.harmony(), 90))'));
  t.music = music;

  // 6. Hết bài thì hiện điểm, bấm chuyển thì vào bài kế tiếp ngay
  act({ name: 'add', song: a, by: 'Minh' });
  act({ name: 'seek', time: status().duration - 1.5 });
  t.autoNext = { seconds: await until(() => state.now?.id === a.id, 45000), card: await until(() => onStage('!document.getElementById("score").hidden'), 2000) };
  await wait(3200); await shot('diem');
  t.autoNext.number = await onStage('document.querySelector("#score .number").textContent');
  if (t.autoNext.card) act({ name: 'skip' });
  t.autoNext.playing = await until(() => state.now?.id === a.id && playing(0.2), 60000);
  t.board = state.board.map((x) => [x.by, x.score]);

  // 7. Điện thoại: tìm và thêm bài qua mạng, mã sai bị từ chối
  const { port, address } = state.phone, at = `http://${address || '127.0.0.1'}:${port}`;
  const send = (p, body, code) => fetch(at + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kara': code }, body: JSON.stringify(body) });
  try {
    const page = await fetch(at + '/'), bad = await send('/api/act', { name: 'skip' }, 'sai'), deny = await send('/api/act', { name: 'seek', time: 1 }, k.settings.token);
    const songs = (await (await send('/api/search', { q: QUERY }, k.settings.token)).json()).songs;
    const added = await send('/api/act', { name: 'add', song: b, by: 'Điện thoại' }, k.settings.token);
    t.phone = { ok: page.status === 200 && bad.status === 403 && deny.status === 400 && songs.length > 0 && added.status === 200 && queue.next()?.by === 'Điện thoại', page: page.status, bad: bad.status, deny: deny.status, songs: songs.length, added: added.status };
    // Cổ vũ, lời nhắn, bài đã hát và yêu thích
    const say = await send('/api/act', { name: 'say', text: 'Hát hay quá!', by: 'Lan' }, k.settings.token), rude = await send('/api/act', { name: 'effect', effect: 'tep:../cai-dat.json' }, k.settings.token);
    for (const c of [{ name: 'emoji', emoji: '❤️' }, { name: 'effect', effect: 'fireworks' }]) await send('/api/act', c, k.settings.token);
    await wait(1200); await shot('co-vu');
    const seen = await onStage('({ say: document.getElementById("say").hidden ? null : document.getElementById("say").innerText, bits: __test.effects().bits })');
    const list = async (kind, text) => (await (await send('/api/library', { kind, text }, k.settings.token)).json()).songs;
    const sung = await list('sung', ''), mark = await send('/api/act', { name: 'favorite', key: b.id, on: true }, k.settings.token), liked = await list('favorite', '');
    const again = await send('/api/act', { name: 'add', key: b.id, by: 'Lan' }, k.settings.token);
    // Tiếng đám đông có kêu và không vượt mức
    const loud = {};
    for (const effect of ['applause', 'cheer']) {
      await send('/api/act', { name: 'effect', effect }, k.settings.token);
      loud[effect] = await onStage(`(async () => {
        const { ctx, out } = __test.effects(), a = ctx.createAnalyser(), d = new Float32Array(a.fftSize = 8192); out.connect(a); let top = 0;
        for (let i = 0; i < 10; i++) { await new Promise((r) => setTimeout(r, 150)); a.getFloatTimeDomainData(d); for (const x of d) top = Math.max(top, Math.abs(x)); }
        out.disconnect(a); return +top.toFixed(2);
      })()`);
    }
    t.cheer = { loud, ok: loud.applause > 0.05 && loud.cheer > 0.05 && loud.applause < 1.2 && loud.cheer < 1.2 && say.status === 200 && rude.status === 400 && /Hát hay quá/.test(seen.say || '') && seen.bits > 0, ...seen, rude: rude.status };
    t.library = { ok: sung.length >= 2 && mark.status === 200 && liked.length === 1 && liked[0].id === b.id && again.status === 200 && queue.list().at(-1).by === 'Lan', sung: sung.length };
  } catch (e) { t.phone = { ...t.phone, ok: false, message: e.message }; }

  // 8. Các tình huống dễ lỗi
  const clearQueue = () => { for (const i of [...queue.list()]) act({ name: 'remove', qid: i.qid }); };
  const edge = t.edge = {};
  // Bấm nút bằng chuột rồi bấm phím cách: dừng hoặc phát, không bấm lại nút đó.
  edge.letGo = await inPanel(`(() => { const b = document.getElementById('toggle'); b.focus(); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); return document.activeElement === document.body; })()`);
  const paused = await until(() => status().state === 'paused', 3000);
  await inPanel(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))`);
  edge.space = !!paused && !!await until(() => status().state === 'playing', 3000);
  // Đang hiện thẻ chuyển bài mà chọn hát bài khác: bài đang chờ được trả về hàng chờ, điện thoại vẫn gửi hình được.
  clearQueue();
  act({ name: 'add', song: b, by: 'Một' }); act({ name: 'add', song: b, by: 'Hai' });
  act({ name: 'seek', time: status().duration - 1.5 });
  edge.card = !!await until(() => state.now?.by === 'Một', 15000);
  await wait(300);
  edge.visual = await inPanel(`!document.querySelector('[data-effect=confetti]').disabled`);
  act({ name: 'play', qid: queue.list()[0].qid });
  edge.putBack = state.now?.by === 'Hai' && queue.next()?.by === 'Một';
  // Bài lỗi khi hàng chờ trống: bài thêm sau vẫn tự phát.
  clearQueue();
  k.addSong({ type: 'file', url: path.join(__dirname, 'khong-co.mp4'), title: 'File hỏng' }, { now: true });
  edge.error = !!await until(() => status().state === 'error' || /Không mở được bài này/.test(state.message), 10000);
  act({ name: 'add', song: a, by: 'Sau lỗi' });
  edge.afterError = !!await until(() => state.now?.by === 'Sau lỗi' && playing(0.2), 60000);
  edge.ok = Object.values(edge).every(Boolean);

  // Bài đã tải: xem ở màn hình chọn bài, chọn và xóa một bài. Chỉ xóa bài do chính bài kiểm tra này tải về, bài đang phát phải bị khóa.
  const saved = t.saved = {}, click = (css) => inPanel(`document.querySelector(${JSON.stringify(css)}).click()`), same = (s) => String(s).normalize('NFC').replace(/\s+/g, ' ').trim(), nameA = same(a.title), nameB = same(b.title), titles = async (css) => (await inPanel(`[...document.querySelectorAll(${JSON.stringify(css)})].map((e) => e.title)`)).map(same); // tên từ hai nguồn có thể ghi dấu khác cách
  await click('#lists [data-kind=saved]');
  saved.cards = !!await until(async () => { const x = await titles('#results .text b'); return x.includes(nameA) && x.includes(nameB); }, 3000);
  await wait(300); await shot('da-tai');
  await click('#manage');
  await until(async () => (await titles('#fileList b')).length > 1, 3000);
  const row = (title, js) => inPanel(`(() => { const li = [...document.querySelectorAll('#fileList li')].find((x) => x.querySelector('b').title.normalize('NFC').replace(/\\s+/g, ' ').trim() === ${JSON.stringify(title)}), box = li?.querySelector('input'); return box ? ${js} : null; })()`);
  saved.locked = await row(nameA, 'box.disabled');
  await row(nameB, 'box.click() ?? true');
  saved.button = await inPanel(`document.getElementById('drop').textContent`);
  await wait(200); await shot('chon-xoa');
  await click('#drop');
  saved.gone = !!await until(async () => !downloader.cached(b.id) && !(await titles('#fileList b')).includes(nameB), 9000) && !fs.existsSync(path.join(downloader.cacheDir, b.id + '.mp4'));
  saved.kept = !!downloader.cached(a.id) && status().state === 'playing';
  await wait(200); saved.note = await inPanel(`document.getElementById('findNote').textContent`);
  await click('#tab-sound'); await wait(200); await shot('cai-dat'); await click('#tab-songs');
  saved.ok = saved.cards && saved.locked && /^Xóa 1 bài/.test(saved.button) && saved.gone && saved.kept && /^Đã xóa 1 bài/.test(saved.note);

  // 9. Link của trang khác, chỉ thử khi có KARA_LINK (nhiều link cách nhau bằng dấu cách)
  for (const link of (process.env.KARA_LINK || '').split(' ').filter(Boolean)) {
    const one = { link };
    (t.links ??= []).push(one);
    try {
      from = Date.now();
      const song = await downloader.look(link);
      Object.assign(one, { title: song.title, duration: song.duration, look: +((Date.now() - from) / 1000).toFixed(1) });
      act({ name: 'add', song, now: true });
      one.playing = await until(() => state.now?.id === song.id && playing(0.3), 120000);
      if (!one.playing) one.message = state.message;
    } catch (e) { one.message = e.message; }
  }

  // 10. Trình phát chính thức của YouTube: tên bài vẫn hiện đè phía trên
  if (!fake) {
    act({ name: 'add', song: a, now: true });
    await until(() => state.now?.id === a.id && playing(0.3), 60000);
    official(state.now, 'Tự kiểm tra.', 5);
    const started = await until(() => playing(5.3), 40000);
    const early = (await overlay()).hidden;
    await wait(5000);
    t.official = { seconds: started, early, overlay: await overlay(), type: k.loaded()?.type };
    await shot('youtube');
  }
  clearQueue();
  act({ name: 'skip' });
  if (state.now) act({ name: 'skip' });
  await wait(300); await shot('nghi');
  t.idle = { now: state.now, queue: queue.list().length };
  if (t.wallIdle) { t.wallIdle.again = await until(async () => { const w = await wallTest(); return w.shown && w.muted; }, 12000); t.wallIdle.from = Math.round((await wallTest()).time); t.wallIdle.ok = !!(t.wallIdle.seconds && t.wallIdle.muted && t.wallIdle.stopped && t.wallIdle.again && t.wallIdle.from >= t.wallIdle.at); }

  results.displays = k.readDisplays();
  results.videos = downloader.list();
  const good = (o) => o && !o.hidden && o.onTop && o.top === 0 && !!o.now;
  t.ok = !!(found.length && t.firstSong.seconds && t.firstSong.full && t.seek.seconds && runs.every((r) => r?.ok) && t.key?.ok && t.keyPlaying && t.preload.seconds && t.nextSong.seconds
    && t.autoNext.playing && t.autoNext.card && t.score?.score > 60 && music.heard && music.live && music.hides && (music.framesMinimized ?? 25) >= 20 && t.phone.ok && t.cheer.ok && t.library.ok && edge.ok && saved.ok && t.suggest.seconds && (!t.wallIdle || t.wallIdle.ok) && t.mirror.shown && t.mirror.fps >= 10 && t.mirror.difference < 40 && t.mirror.off && !t.idle.now && good(t.overlayFile) && t.overlayFile.next === b.title.replace(/\s+/g, ' ').trim() && (fake || (t.official.seconds && t.official.type === 'youtube' && good(t.official.overlay))));
  k.save();
  console.log(JSON.stringify(t, null, 1));
  return t.ok;
}

const paged = (find) => Object.assign(find, { page: async (q, kind, n = 0) => ({ songs: n ? [{ id: 'PPPPPPPPPP' + n, title: `Bài ở trang ${n + 1}`, channel: 'Kênh', duration: 200, views: 0 }] : await find(q), more: n < 2, page: n }) }); // tìm giả có ba trang
module.exports = { run, offline: false, backdrop: !fake && !GIA, fakeResolve: fake ? fakeResolve : undefined, fakeSearch: fake ? paged(async () => SONGS) : GIA ? paged(async () => GIA) : undefined,
  fakeTools: GIA && ((tools) => { tools.yt = async (args) => { const s = GIA.find((x) => args.at(-1).endsWith(x.id)), to = args[args.indexOf('-o') + 1]; if (s) fs.copyFileSync(s.file, to.replace('%(ext)s', path.extname(s.file).slice(1))); return ''; }; }),
  fakeSuggest: fake ? async (q) => (q ? ['diễm xưa', 'diễm xưa khánh ly'] : []) : undefined };
