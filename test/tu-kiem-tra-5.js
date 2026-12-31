// Tự kiểm tra các phần của bản chính: thư mục nhạc, định dạng cũ, danh sách riêng, xoay vòng, tốc độ, tông, loa, lời chúc, PIN, sao lưu.
// Chạy bằng --selftest-5. Tự tạo vài video mẫu bằng FFmpeg nên không cần mạng, trừ phần gợi ý bài.
const fs = require('fs'), os = require('os'), path = require('path');
const SHOTS = process.env.KARA_SHOT;

module.exports = async function run(k) {
  const { win, tools, folder, converter, restore, backup, sounds, state, results, queue, stage, control, library, act, openList, status, loaded, settings, wait } = k, t = results.tests;
  const until = async (fn, ms) => { const from = Date.now(); while (Date.now() - from < ms) { if (await fn()) return +((Date.now() - from) / 1000).toFixed(1) || 0.1; await wait(50); } return false; };
  const playing = (after = 0.5) => status().state === 'playing' && status().time > after;
  const inPanel = (code) => control.webContents.executeJavaScript(code), onStage = (code) => stage.webContents.executeJavaScript(code);
  const shot = async (name, views = ['dieu-khien', 'chieu']) => { if (SHOTS) for (const [n, v] of [['dieu-khien', control], ['chieu', stage]]) if (views.includes(n)) { try { fs.writeFileSync(path.join(SHOTS, `${name}-${n}.png`), (await v.webContents.capturePage()).toPNG()); } catch { (t.missing ??= []).push(`${name}-${n}${win.isMinimized() ? ' (cửa sổ bị thu nhỏ)' : ''}`); } } };
  const see = (id) => onStage(`(() => { const e = document.getElementById(${JSON.stringify(id)}); return e.hidden ? null : e.innerText; })()`), click = (css) => inPanel(`document.querySelector(${JSON.stringify(css)}).click()`), sound = () => onStage('__test.sound()');
  const refuse = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  stage.webContents.setAudioMuted(!process.env.KARA_LOA); // KARA_LOA: để tiếng ra loa, dùng khi kiểm tra việc chọn loa
  t.selftest = 5;
  await tools.ensure();

  // 0. Vài bài mẫu: MP4 đọc thẳng được, AVI và MPG phải chuyển đổi. Bài thứ hai to hơn bài đầu 15 dB.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'karapc-nhac-')); fs.mkdirSync(path.join(dir, 'Khanh Ly'));
  const make = (name, loud, codec, long = 40) => tools.runFfmpeg(['-f', 'lavfi', '-i', `testsrc2=size=640x360:rate=25:duration=${long}`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${long},tremolo=f=2:d=0.6,volume=${loud}dB`, ...codec, '-shortest', path.join(dir, name)]);
  await make('50123 - Diễm Xưa - Khánh Ly (Karaoke tone nam).mp4', 0, ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac']);
  await make('Khanh Ly/Hạ Trắng.avi', 15, ['-c:v', 'mpeg4', '-q:v', '5', '-c:a', 'libmp3lame']);
  await make('Cát Bụi.mpg', 0, ['-c:v', 'mpeg2video', '-q:v', '5', '-c:a', 'mp2']);
  fs.writeFileSync(path.join(dir, 'Hỏng.avi'), 'không phải video'); fs.writeFileSync(path.join(dir, 'ghi-chu.txt'), 'x');

  // 1. Mở thư mục: chỉ đọc thư mục đó, tên bài và ca sĩ lấy từ tên file, tìm không dấu được
  const f = t.folder = {};
  settings.folder = dir;
  await click('#lists [data-kind=folder]'); f.shown = await until(() => inPanel('document.querySelectorAll("#results.rows > li").length === 4'), 8000);
  f.names = await inPanel('[...document.querySelectorAll("#results .text b")].map((e) => e.textContent)'); f.text = await inPanel('document.getElementById("folderText").textContent'); await shot('thu-muc', ['dieu-khien']);
  f.search = (await openList('folder', 'khanh ly')).map((s) => s.title);
  f.ok = !!(f.shown && f.names.some((n) => /^Diễm Xưa/.test(n)) && f.search.length === 1 && f.text.includes('4 bài'));

  // 2. File AVI, MPG: tự chuyển đổi rồi phát. File hỏng thì báo và qua bài khác.
  const c = t.convert = {}, keys = Object.fromEntries((await openList('folder', '')).map((s) => [s.title.split(' ')[0], s.key]));
  act({ name: 'add', key: keys['Hạ'] }); c.avi = await until(() => playing(1), 60000); c.note = converter.list().length;
  act({ name: 'add', key: keys['Cát'] }); act({ name: 'add', key: keys['Hỏng.avi'] || keys['Hỏng'] });
  c.ahead = await until(() => converter.list().length === 2, 60000); c.failed = await until(() => queue.list().some((i) => i.failed), 10000);
  await shot('chuyen-doi', ['dieu-khien']);
  c.size = await onStage('document.getElementById("file").videoWidth');
  act({ name: 'skip' }); c.mpg = await until(() => state.now?.title === 'Cát Bụi' && playing(1), 15000);
  act({ name: 'skip' }); c.broken = await until(() => /Không mở được bài này/.test(state.message), 8000); await until(() => !state.now, 8000);
  c.ok = !!(c.avi && c.ahead && c.failed && c.mpg && c.broken && c.size === 640);

  // 3. Danh sách riêng, qua giao diện
  const l = t.lists = {};
  await inPanel(`(() => { document.querySelector('#results .text').closest('li').querySelector('[title="Thêm vào danh sách riêng"]').click(); })()`); await until(() => inPanel('document.getElementById("listDialog").open'), 3000);
  await inPanel(`(() => { document.getElementById('listNewName').value = 'Bài của Lan'; document.querySelector('#listNew button').click(); })()`); l.made = await until(() => state.lists[0]?.count === 1, 3000); await wait(200); await shot('hop-danh-sach', ['dieu-khien']);
  await click('#listDone'); const id = state.lists[0].id;
  for (const x of ['Hạ', 'Diễm']) act({ name: 'list-put', id, on: true, key: keys[x] });
  await click('#lists [data-kind=lists]'); await wait(400); await shot('danh-sach', ['dieu-khien']);
  await click('#listRows .open'); l.opened = await until(() => inPanel('document.querySelectorAll("#results > li").length === 3'), 3000); await wait(300); await shot('mot-danh-sach', ['dieu-khien']);
  l.sing = act({ name: 'list-sing', id, by: 'Lan' }).count; l.playing = await until(() => playing(0.5), 60000); l.queue = queue.list().length;
  l.ok = !!(l.made && l.opened && l.sing === 3 && l.playing && l.queue === 2);

  // 4. Xoay vòng và kéo thả
  const q = t.queue = {}, who = () => queue.list().map((i) => i.by).join(' ');
  for (const by of ['Lan', 'Minh', 'Hoa', 'Minh']) act({ name: 'add', key: keys['Diễm'], by });
  q.before = who(); await click('#fair'); await until(() => queue.fair(), 3000); await wait(200); q.fair = who();
  const order = queue.list().map((i) => i.qid);
  await inPanel(`(() => { const rows = [...document.querySelectorAll('#queue > li')], data = new DataTransfer(), a = rows.at(-1), b = rows[0], r = b.getBoundingClientRect(), send = (e, type) => e.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientY: r.y + 3 })); send(a, 'dragstart'); send(b, 'dragover'); send(b, 'drop'); send(a, 'dragend'); })()`);
  q.dragged = await until(() => queue.list()[0].qid === order.at(-1), 3000); await wait(200); await shot('hang-cho', ['dieu-khien']);
  if (SHOTS) { const [w, h] = win.getSize(); for (const [x, y] of [[1020, 660], [1536, 824]]) { win.setSize(x, y); await wait(700); await shot(`rong-${x}`, ['dieu-khien']); } win.setSize(w, h); await wait(400); }
  q.ok = !!(q.before === 'Lan Lan Lan Minh Hoa Minh' && q.fair.startsWith('Minh Hoa Lan') && q.dragged);
  await click('#fair'); for (const i of [...queue.list()]) queue.remove(i.qid);

  // 5. Tốc độ, tông nam nữ, độ to, tiếng chờ hình, loa
  const a = t.audio = {};
  act({ name: 'add', key: keys['Diễm'], now: true }); await until(() => state.now?.title.startsWith('Diễm') && playing(1), 20000);
  a.speakers = await inPanel('[...document.getElementById("speaker").options].map((o) => o.value)'); const spk = a.speakers.find(Boolean);
  if (spk) { await inPanel(`kara.options({ speaker: ${JSON.stringify(spk)} })`); a.sink = await until(async () => { const s = await sound(); return s.audioSink || (s.audioSink === null && s.sink); }, 4000); a.from = Date.now(); }
  act({ name: 'rate', value: 120 }); await wait(1500); const t0 = status().time, w0 = Date.now(); await wait(4000); a.speed = +((status().time - t0) / ((Date.now() - w0) / 1000)).toFixed(2); a.rate = (await sound()).rate;
  a.tone = act({ name: 'tone', who: 'nu' }).key; a.same = act({ name: 'tone', who: 'nam' }).key; act({ name: 'tone', who: 'nu' });
  a.quiet = library.loudness(library.get(keys['Diễm'])); a.trim = (await sound()).trim;
  await inPanel(`kara.options({ lag: 150 })`); a.lag = await until(async () => Math.abs((await sound()).lag - 0.15) < 0.01, 3000);
  await click('#tab-sound'); await wait(300); await shot('cai-dat', ['dieu-khien']);
  act({ name: 'add', key: keys['Hạ'], now: true }); await until(() => state.now?.title.startsWith('Hạ') && playing(1), 20000); a.back = (await sound()).rate;
  a.loud = await until(() => library.loudness(library.get(keys['Hạ'])) !== null, 15000) && library.loudness(library.get(keys['Hạ'])); await wait(3500); a.trimLoud = (await sound()).trim;
  if (spk) { const s = await sound(); a.sink &&= !!s.audioSink; } a.to = Date.now();
  await inPanel(`kara.options({ speaker: '', lag: 0 })`);
  a.ok = !!(a.speed > 1.12 && a.speed < 1.28 && a.rate === 1.2 && Math.abs(a.tone) >= 4 && a.same === 0 && a.lag && a.back === 1 && a.loud - a.quiet > 9 && a.trimLoud < 0.75 && a.trim > a.trimLoud && (!spk || a.sink));

  // 6. Lời chúc, chữ chạy, không khí ngày lễ, ảnh của bạn
  const s = t.show = {};
  act({ name: 'greet', text: 'Chúc mừng sinh nhật Lan!' }); await wait(900); s.greet = await see('greet'); await shot('loi-chuc', ['chieu']);
  const gif = path.join(sounds.folder, 'Tuyet voi kiem tra.gif'); await tools.runFfmpeg(['-f', 'lavfi', '-i', 'testsrc=size=240x160:rate=5:duration=2', gif]);
  s.button = await until(() => sounds.list().some((x) => x.label.startsWith('Tuyet voi') && x.image), 4000); act({ name: 'effect', effect: 'tep:Tuyet voi kiem tra.gif' }); s.own = await until(() => onStage('!document.getElementById("own").hidden'), 4000); await wait(200); await shot('anh-cua-ban', ['chieu']); fs.rmSync(gif, { force: true });
  await inPanel(`kara.options({ ticker: 'Chào mừng cả nhà đến với buổi hát tối nay' })`); s.whileSinging = await see('ticker');
  act({ name: 'skip' }); await until(() => !state.now, 5000);
  for (const mood of ['tet', 'noel', 'sinh-nhat']) { await inPanel(`kara.options({ mood: '${mood}' })`); await wait(5200); s[mood] = await see('cardLabel'); await shot(`khong-khi-${mood}`, ['chieu']); }
  s.ticker = await see('ticker'); await inPanel(`kara.options({ mood: '', ticker: '' })`); await wait(300); s.off = await see('ticker') === null && (await onStage('__test.effects()')).bits === 0;
  s.ok = !!(s.greet && s.button && s.own && s.whileSinging === null && s.tet === 'Chúc mừng năm mới' && s.ticker && s.off);

  // 7. Mã PIN: khách chỉ chọn bài, bỏ bài của mình và cổ vũ. Nhập đúng PIN thì điều khiển được.
  const p = t.pin = {}, base = `http://127.0.0.1:${state.phone.port}`, call = async (where, body, more = {}) => { const r = await fetch(`${base}/api/${where}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kara': settings.token, 'X-May': 'dien-thoai-1', ...more }, body: JSON.stringify(body) }); return r.json(); };
  p.needPin = (await inPanel(`kara.options({ guest: true })`)).error; await inPanel(`kara.options({ pin: '2468' })`); await inPanel(`kara.options({ guest: true })`);
  act({ name: 'add', key: keys['Diễm'] }); await until(() => playing(0.5), 15000); act({ name: 'add', key: keys['Cát'], by: 'Chủ nhà' });
  const own = await call('act', { name: 'add', key: keys['Hạ'], by: 'Khách' });
  p.guest = [(await call('act', { name: 'skip' })).error, (await call('act', { name: 'remove', qid: queue.list()[0].qid })).error, (await call('act', { name: 'effect', effect: 'applause' })).ok, (await call('act', { name: 'remove', qid: own.qid })).ok, (await call('act', { name: 'list-drop', id })).error];
  p.wrong = (await call('host', { pin: '1111' })).error; const key = (await call('host', { pin: '2468' })).key;
  p.host = [(await call('host', {}, { 'X-Chu': key })).host, (await call('act', { name: 'key', value: 1 }, { 'X-Chu': key })).ok];
  p.leak = JSON.stringify(await (await fetch(`${base}/api/events?k=${settings.token}`).then((r) => { const reader = r.body.getReader(); return reader.read().then(({ value }) => { reader.cancel(); return Buffer.from(value).toString(); }); }))).match(/2468|dien-thoai-1|karapc-nhac/); // PIN, mã điện thoại và đường dẫn không được lộ ra
  await click('#tab-phone'); await wait(300); await shot('dien-thoai', ['dieu-khien']);
  await inPanel(`kara.options({ pin: '' })`); p.open = (await call('act', { name: 'key', value: 0 })).ok;
  p.ok = !!(p.needPin && p.guest[0] && p.guest[1] && p.guest[2] && p.guest[3] && p.guest[4] && p.wrong && key && p.host[0] && p.host[1] && !p.leak && p.open && !settings.guest);

  // 8. Sao lưu rồi khôi phục, bảng xếp hạng từ trước tới nay
  const b = t.backup = {};
  for (const [title, by, score] of [['Diễm Xưa', 'Lan', 88], ['Diễm Xưa', 'Minh', 93], ['Hạ Trắng', 'Lan', 76]]) library.addScore({ title, by, score, level: 'vua' }, settings.sessionAt);
  const text = backup.pack({ ...settings, theme: 'sang' }, library); b.private = /"token"|"pin"/.test(text);
  library.dropList(id); library.removeScore(library.board(0)[0].n); b.back = restore(text); b.theme = settings.theme; b.lists = library.lists(); b.bad = refuse(() => restore('{"a":1}'));
  b.people = library.top('nguoi').map((x) => `${x.by} ${x.score}`); b.songs = library.top('bai').map((x) => `${x.title} ${x.score}`);
  await click('#tab-score'); await click('#boardKind [data-kind=nguoi]'); await wait(400); await shot('xep-hang-sang', ['dieu-khien']);
  b.ok = !!(!b.private && b.back.lists === 1 && b.back.scores === 1 && b.theme === 'sang' && b.lists[0].count === 3 && b.lists[0].name === 'Bài của Lan' && b.bad && b.people[0] === 'Minh 93' && b.songs[0] === 'Diễm Xưa 93');
  for (const tab of ['songs', 'cheer', 'sound', 'phone', 'record', 'duel']) { await click(`#tab-${tab}`); if (tab === 'songs') await click('#lists [data-kind=home]'); await wait(300); await shot(`sang-${tab}`, ['dieu-khien']); }
  await inPanel(`kara.options({ theme: 'toi' })`); await click('#tab-cheer'); await wait(300); await shot('co-vu', ['dieu-khien']);

  // 9. Gợi ý bài tiếp theo, cần mạng
  if (process.argv.includes('--selftest-goi-y')) { const g = t.advice = {}, [one] = await k.search('diễm xưa karaoke'); library.sung({ type: 'youtube', ...one }); const from = Date.now(); g.list = (await openList('advice', '')).map((x) => x.title); g.seconds = +((Date.now() - from) / 1000).toFixed(1); g.ok = g.list.length >= 6; }

  const stop = async () => { for (const i of [...queue.list()]) queue.remove(i.qid); act({ name: 'skip' }); await until(() => !state.now && !loaded(), 8000); await wait(300); };
  await stop();

  // Đợi tách lời xong mới phát, và chấm bù đoạn đầu. Làm trước khi đổi thư mục lưu, vì lúc đó bộ tách giọng được mở lại.
  await require('./tu-kiem-tra-6')(k, true);
  // Bấm vào hình để chọn bài, và ghi tên hai người cùng hát.
  await require('./tu-kiem-tra-9')(k, true);

  // 10. Đổi thư mục lưu rồi đưa về chỗ cũ. Chuyển cả kho bài nên chỉ làm khi chạy với dữ liệu thử (KARA_APPDATA).
  if (process.env.KARA_APPDATA) {
    const m = t.store = {}, place = require('../lib/place'), was = state.store.path, to = place.inside(fs.mkdtempSync(path.join(os.tmpdir(), 'kho '))); m.before = place.size(was);
    act({ name: 'add', key: keys['Hạ'] }); await until(() => playing(0.3), 15000); m.busy = await k.moveStore(to).catch((e) => e.message); await stop();
    const from = Date.now(); await k.moveStore(to); m.seconds = +((Date.now() - from) / 1000).toFixed(1); m.there = place.size(to); m.left = place.size(was).count; m.shown = await inPanel(`document.getElementById('storePath').textContent`);
    act({ name: 'add', key: keys['Hạ'] }); m.plays = await until(() => playing(0.3), 15000); await click('#tab-sound'); await wait(300); await shot('doi-thu-muc', ['dieu-khien']); await stop();
    await k.moveStore(was); m.back = place.size(was).count; m.gone = !fs.existsSync(to); fs.rmSync(path.dirname(to), { recursive: true, force: true });
    m.ok = !!(typeof m.busy === 'string' && m.before.count > 0 && m.there.count === m.before.count && m.left === 0 && m.shown.includes(to) && m.plays && m.back >= m.before.count && m.gone);
  }

  // 11. Giao diện theo Windows. Đổi sang tiếng Anh rồi trở lại, đang có bài thì chưa cho đổi.
  const n = t.language = {}, { nativeTheme } = require('electron');
  await inPanel(`kara.options({ theme: 'may' })`); n.look = `${nativeTheme.themeSource} ${state.look.theme} ${await inPanel('document.documentElement.dataset.theme')}`; n.system = n.look.startsWith('system') && (state.look.theme === 'toi') === nativeTheme.shouldUseDarkColors; await inPanel(`kara.options({ theme: 'toi' })`);
  const page = (run, code) => Promise.race([run(code).catch(() => ''), wait(1000)]), speak = async (l, tab) => { inPanel(`kara.options({ lang: '${l}' })`).catch(() => {}); return until(async () => (await page(onStage, 'document.documentElement.lang + document.readyState')) === `${l}complete` && (await page(inPanel, `document.getElementById('tab-songs').textContent`)) === tab, 10000); };
  act({ name: 'add', key: keys['Hạ'] }); await until(() => playing(0.3), 15000); n.busy = (await inPanel(`kara.options({ lang: 'en' })`)).error; await stop();
  n.en = await speak('en', 'Songs'); await wait(800); n.idle = await see('card'); n.queue = await inPanel(`document.getElementById('empty').textContent`); n.phone = /<html lang="en">[\s\S]*Queue/.test(await (await fetch(`http://127.0.0.1:${state.phone.port}/`)).text()); await shot('tieng-anh');
  act({ name: 'add', key: keys['Hạ'], by: 'Lan' }); n.plays = await until(() => playing(0.3), 15000); await wait(300); n.now = await inPanel(`document.getElementById('nowBy').textContent`); await shot('tieng-anh-hat'); await stop();
  n.vi = await speak('vi', 'Chọn bài');
  n.ok = !!(n.system && n.busy && n.en && /Pick a song to start/.test(n.idle) && /^No songs yet/.test(n.queue) && n.phone && n.plays && n.now === 'Picked by Lan' && n.vi);
  k.shelf.remove(converter.list().map((x) => x.key).filter((x) => Object.values(keys).includes(x))); fs.rmSync(dir, { recursive: true, force: true });
  results.finished = new Date().toISOString();
  t.ok = ['folder', 'convert', 'lists', 'queue', 'audio', 'show', 'pin', 'backup', 'wait', 'makeup', 'picture', 'singers', 'touch', 'language'].every((x) => t[x].ok) && (!t.advice || t.advice.ok) && (!t.store || t.store.ok);
  k.save();
  console.log(JSON.stringify(t, null, 1));
  return t.ok;
};
