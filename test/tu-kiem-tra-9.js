// Tự kiểm tra bấm vào hình để chọn bài (chuột, và ngón tay trên trang điện thoại) và ghi tên hai người cùng hát. Không cần mạng.
// Chạy riêng bằng --selftest-9, hoặc nằm trong --selftest-5.
const fs = require('fs'), os = require('os'), path = require('path');
const SHOTS = process.env.KARA_SHOT;

module.exports = async function run(k, inside = false) {
  const { tools, state, results, queue, stage, control, library, recordings, act, status, loaded, settings, wait } = k, t = results.tests, { BrowserWindow } = require('electron');
  const until = async (fn, ms) => { const from = Date.now(); while (Date.now() - from < ms) { if (await fn()) return +((Date.now() - from) / 1000).toFixed(1) || 0.1; await wait(50); } return false; };
  const inPanel = (code) => control.webContents.executeJavaScript(code), onStage = (code) => stage.webContents.executeJavaScript(code), click = (css) => inPanel(`document.querySelector(${JSON.stringify(css)}).click()`);
  const shot = async (name, view = control) => { if (SHOTS) try { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${name}.png`), (await view.webContents.capturePage()).toPNG()); } catch { /* cửa sổ bị che */ } };
  const empty = () => { for (const i of [...queue.list()]) queue.remove(i.qid); }, stop = async () => { empty(); for (let i = 0; i < 3 && state.now; i++) { act({ name: 'skip' }); await until(() => !state.now, 1500); } await until(() => !state.now && !loaded(), 8000); await wait(300); };
  const names = () => queue.list().map((i) => [i.by, i.by2].filter(Boolean).join('+')).join(' '), type = (id, value) => inPanel(`(() => { const e = document.getElementById('${id}'); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('input')); })()`);
  stage.webContents.setAudioMuted(true);
  await tools.ensure(); await stop();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'karapc-hai-')), was = { record: settings.record, autoGuide: settings.autoGuide };
  const make = async (name, long) => { const url = path.join(dir, name); await tools.runFfmpeg(['-f', 'lavfi', '-i', `testsrc2=size=640x360:rate=25:duration=${long}`, '-f', 'lavfi', '-i', `sine=frequency=330:duration=${long},tremolo=f=2:d=0.6`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', url]); return { type: 'file', url, title: name.slice(0, -4) }; };
  const songs = []; for (const n of ['Gõ Cửa Trái Tim', 'Căn Nhà Màu Tím', 'Duyên Phận', 'Hạ Trắng', 'Cát Bụi']) songs.push(await make(`${n}.mp4`, 40));

  // Bài đang hát, để các bài chọn sau nằm yên trong hàng chờ
  await inPanel('kara.options({ record: true, autoGuide: false })');
  act({ name: 'add', key: (library.sung(songs[0]), library.keyOf(songs[0])), by: 'Lan' }); await until(() => status().state === 'playing' && status().time > 0.3, 20000);
  for (const s of songs.slice(1)) library.sung(s);

  // 1. Máy tính: bấm vào hình là thêm bài với tên đang ghi. Bấm đúp chỉ thêm một bài, bấm nút sao trên hình thì không thêm.
  const c = t.picture = {};
  await click('#tab-songs'); await click('#lists [data-kind=sung]'); await until(() => inPanel('document.querySelectorAll("#results .shot").length >= 5'), 5000); await wait(200);
  const at = (css) => inPanel(`(() => { const r = document.querySelector(${JSON.stringify(css)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
  const press = async (css, times = 1) => { const p = await at(css); for (let n = 1; n <= times; n++) for (const type of ['mouseDown', 'mouseUp']) control.webContents.sendInputEvent({ type, ...p, button: 'left', clickCount: n }); await wait(400); };
  await type('forWho', 'Lan'); await type('forMate', 'Minh');
  await press('#results li:nth-child(1) .shot'); c.one = names(); await shot('bam-hinh'); await press('#results li:nth-child(2) .shot', 2); c.twice = queue.list().length;
  await press('#results li:nth-child(3) .star'); c.star = queue.list().length; await type('forWho', ''); await type('forMate', '');
  c.ok = c.one === 'Lan+Minh' && c.twice === 2 && c.star === 2;

  // 2. Ghi lại tên cho bài đang chờ và bài đang hát
  const w = t.singers = {}, fill = async (one, two) => { await until(() => inPanel('document.getElementById("whoDialog").open'), 3000); await shot('hop-ten'); await inPanel(`(() => { const [a, b] = document.querySelectorAll('#whoDialog input'); a.value = ${JSON.stringify(one)}; b.value = ${JSON.stringify(two)}; document.querySelector('#whoDialog .primary').click(); })()`); await until(() => inPanel('!document.getElementById("whoDialog").open'), 3000); };
  await click('#queue .whose'); await fill('Hoa', ''); w.queue = names(); await click('#nowBy .whose'); await fill('Lan', 'Tú'); w.now = await until(() => onStage(`document.querySelector('#now span').textContent === 'Lan và Tú'`), 3000);
  try { act({ name: 'singers', qid: queue.list()[0].qid, by: 'X' }, { host: false, phone: 'may-khac' }); } catch (e) { w.refused = e.message; } w.kept = names();
  // 3. Hát xong: điểm, bản thu và thẻ điểm mang tên cả hai, sửa ở đâu thì chỗ kia đổi theo
  await until(() => recordings.active() && status().time > 17, 30000); const round = state.round;
  const feed = setInterval(() => inPanel(`kara.sendScore({ round: ${round}, score: 88, parts: { steady: 0.9 }, comment: '', enough: true, leak: false, sung: 30 })`).catch(() => {}), 20);
  act({ name: 'seek', time: 34 }); await until(() => status().time > 34, 5000); await wait(200); act({ name: 'skip' }); clearInterval(feed);
  const row = (x) => x && [x.by, x.by2, x.score].join(' '); w.score = await until(() => row(state.board[0]) === 'Lan Tú 88', 3000); w.record = await until(() => row(state.recordings[0]) === 'Lan Tú 88', 8000); w.card = await onStage(`document.querySelector('#score .who').textContent`); await shot('the-diem-hai-nguoi', stage);
  if (w.record) { await inPanel(`kara.recordName(${JSON.stringify(state.recordings[0].id)}, 'Lan', 'Ngọc')`); w.fromRecord = await until(() => row(state.board[0]) === 'Lan Ngọc 88', 3000); await inPanel(`kara.scoreName(${state.board[0].n}, 'Mai', 'Ngọc')`); w.fromScore = await until(() => row(state.recordings[0]) === 'Mai Ngọc 88', 3000); }
  w.people = library.top('nguoi').map((x) => `${x.by} (${x.mate})`).sort().join(', '); await click('#tab-score'); await wait(300); await shot('diem-hai-nguoi'); await click('#tab-record'); await wait(300); await shot('ban-thu-hai-nguoi');
  w.ok = !!(w.queue === 'Hoa Lan+Minh' && w.now && w.refused && w.kept === w.queue && w.score && w.record && w.card === 'Điểm của Lan và Tú' && w.fromRecord && w.fromScore && w.people === 'Mai (Ngọc), Ngọc (Mai)');

  // 4. Điện thoại: chạm vào hình là chọn. Vuốt để cuộn, vuốt ngang, giữ lâu và chạm để dừng trang đang trôi đều không chọn.
  const f = t.touch = {}, phone = new BrowserWindow({ width: 400, height: 760, show: false, title: 'Điện thoại thử', webPreferences: { partition: 'dien-thoai-thu' } }), page = phone.webContents, onPhone = (code) => page.executeJavaScript(code);
  try {
    phone.showInactive(); await page.loadURL('about:blank'); /* chưa mở trang nào thì lệnh gửi đi không được trả lời */ page.debugger.attach('1.3'); const send = (name, o) => page.debugger.sendCommand(name, o);
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await page.loadURL(`http://127.0.0.1:${state.phone.port}/#${settings.token}`); await onPhone(`(() => { for (const [id, v] of [['name', 'Hoa'], ['mate', 'Nam']]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); } document.querySelector('[data-list=sung]').click(); })()`);
    await until(() => onPhone('document.querySelectorAll("#results .shot").length >= 5'), 8000); await wait(300);
    const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
    const middle = () => onPhone(`(() => { const r = document.querySelector('#results .shot').getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`), top = async () => { await onPhone('scrollTo(0, 0)'); await wait(500); };
    const swipe = async (dx, dy, ms) => { const [x, y] = await middle(); await touch('touchStart', x, y); for (let i = 1; i <= 6; i++) { await wait(ms / 6); await touch('touchMove', x + (dx * i) / 6, y + (dy * i) / 6); } await touch('touchEnd'); return [x, y]; };
    const count = async () => { await wait(400); return queue.list().length; }, from = await count();
    await swipe(0, -200, 200); f.scrolled = await onPhone('scrollY') > 50; f.swipe = await count() - from; await wait(600); await top();
    await swipe(110, 3, 150); f.side = await count() - from; await top();
    { const [x, y] = await middle(); await touch('touchStart', x, y); await wait(900); await touch('touchEnd'); f.hold = await count() - from; }
    { const [x, y] = await swipe(0, -200, 50); await wait(50); await touch('touchStart', x, y); await wait(40); await touch('touchEnd'); f.drift = await count() - from; await wait(800); await top(); }
    { const [x, y] = await middle(); await touch('touchStart', x, y); await wait(70); await touch('touchMove', x + 2, y + 2); await touch('touchEnd'); await wait(200); await shot('cham-hinh', phone); f.tap = await count() - from; f.by = names().split(' ').at(-1); }
    f.ok = f.scrolled && [f.swipe, f.side, f.hold, f.drift].every((n) => n === 0) && f.tap === 1 && f.by === 'Hoa+Nam';
  } catch (e) { f.ok = false; f.error = e.message; } finally { phone.destroy(); }

  await stop(); for (const s of library.board(0)) library.removeScore(s.n); for (const r of recordings.list()) recordings.remove(r.id);
  await inPanel(`kara.options(${JSON.stringify(was)})`); fs.rmSync(dir, { recursive: true, force: true });
  const ok = c.ok && w.ok && f.ok;
  if (inside) return ok;
  results.finished = new Date().toISOString(); t.ok = ok; k.save(); console.log(JSON.stringify(t, null, 1));
  return ok;
};
