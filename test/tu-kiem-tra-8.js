// Tự kiểm tra chuyển trang tìm kiếm, buổi mới, tên người hát và tìm bằng giọng nói. Chạy bằng --selftest-8 (YouTube thật), hoặc thêm --selftest-base= để dùng kết quả tìm giả.
// KARA_NOI: một file WAV có người đọc tên bài, dùng cho phần điện thoại. Muốn thử micro của máy thì thêm --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<file đó>.
// KARA_NOI_LA: chữ phải nghe ra (viết thường, đúng dấu). Máy chưa có bộ nhận giọng nói thì bài thử tải về, khoảng 104 MB.
const fs = require('fs'), https = require('https'), path = require('path');
const SHOTS = process.env.KARA_SHOT, VOICE = process.env.KARA_NOI, WORDS = process.env.KARA_NOI_LA || '';
module.exports = async function run(k) {
  const { control, results, state, queue, library, settings, wait, remote } = k, t = results.tests, js = (code) => control.webContents.executeJavaScript(code);
  const until = async (fn, ms) => { const from = Date.now(); while (Date.now() - from < ms) { if (await fn()) return +((Date.now() - from) / 1000).toFixed(1) || 0.1; await wait(50); } return false; };
  const shot = async (name) => { if (SHOTS) try { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${name}.png`), (await control.webContents.capturePage()).toPNG()); } catch { /* cửa sổ bị che */ } };
  const click = (id) => js(`document.getElementById('${id}').click()`), titles = () => js(`[...document.querySelectorAll('#results b')].map((b) => b.textContent)`), text = (id) => js(`(() => { const e = document.getElementById('${id}'); return e.hidden ? null : e.textContent.trim(); })()`);
  const by = (list) => list.map((x) => [x.title, x.by, x.score]);

  // 1. Chuyển trang
  const p = t.pages = {};
  await js(`(() => { const q = document.getElementById('query'); q.value = 'nơi này có anh'; document.getElementById('find').requestSubmit(); })()`);
  p.first = await until(async () => (await titles()).length && (await text('pageNote')) === 'Trang 1', 60000); const one = await titles(); p.prevOff = await js(`document.getElementById('prevPage').disabled`); await js(`document.getElementById('pager').scrollIntoView()`); await wait(300); await shot('trang-1');
  await click('nextPage'); p.second = await until(async () => (await text('pageNote')) === 'Trang 2', 60000); const two = await titles(); await click('nextPage'); p.third = await until(async () => (await text('pageNote')) === 'Trang 3', 60000); const three = await titles();
  p.counts = [one.length, two.length, three.length]; await click('prevPage'); p.back = await until(async () => (await text('pageNote')) === 'Trang 2', 5000) && JSON.stringify(await titles()) === JSON.stringify(two);
  p.ok = !!(p.first && p.prevOff && p.second && p.third && p.back && Math.min(...p.counts) > 0 && JSON.stringify(two) !== JSON.stringify(three));

  // 2. Ghi tên người hát khi chọn bài
  const w = t.who = {};
  await js(`(() => { const f = document.getElementById('forWho'); f.value = 'Lan'; f.dispatchEvent(new Event('input')); f.dispatchEvent(new Event('change')); })()`); await js(`document.querySelector('#results .add, #results button.primary')?.click()`);
  await until(() => queue.list().length || state.now, 5000); w.by = queue.list()[0]?.by || state.now?.by; w.ok = w.by === 'Lan'; for (const i of [...queue.list()]) queue.remove(i.qid); if (state.now) k.act({ name: 'skip' });

  // 3. Buổi mới, quay lại, xóa hết điểm
  const b = t.session = {}; settings.sessionAt = 0; library.addScore({ title: 'Bài một', by: 'Lan', score: 90, level: 'vua' }); const two2 = library.addScore({ title: 'Bài hai', by: '', score: 80, level: 'vua' }); await js(`document.getElementById('tab-score').click()`);
  await js(`kara.scoreName(${two2.n}, 'Minh')`); b.named = await until(() => by(state.board).some((x) => x[1] === 'Minh'), 3000); await wait(200); await shot('bang-diem');
  await click('newSession'); b.empty = await until(() => state.board.length === 0, 3000); await wait(200); b.note = await text('boardNote'); b.hint = await text('boardEmpty'); await shot('buoi-moi'); await click('undoSession'); b.undone = await until(() => state.board.length === 2, 3000);
  await click('clearScores'); await wait(200); b.ask = await text('boardNote'); b.waits = library.countScores() === 2; await shot('hoi-xoa'); await click('clearNo'); b.kept = library.countScores() === 2; await click('clearScores'); await click('clearYes'); b.gone = await until(() => state.scored === 0 && !state.board.length, 3000); await wait(200); b.after = await text('boardNote');
  b.ok = !!(b.named && b.empty && b.undone && b.waits && b.kept && b.gone && /Xóa 2 điểm/.test(b.ask) && /Đã xóa 2 điểm/.test(b.after));

  // 4. Giọng nói qua micro của máy
  const v = t.voice = { ok: true }, clean = (s) => String(s || '').toLowerCase().trim();
  if (VOICE) {
    const talking = () => text('talking'); let line = '';
    if (!(await js('kara.hearReady()')).ready) { const from = Date.now(); await click('talk'); await until(async () => /tải/.test(line = await talking() || ''), 5000); v.loading = line; await shot('tai-bo-nghe'); await until(async () => !/đang tải/.test(line = await talking() || ''), 900000); v.loaded = line; v.seconds = Math.round((Date.now() - from) / 1000); }
    v.ready = (await js('kara.hearReady()')).ready;
    if (await js('__test.frames()') > 0) {
      // File giả micro phát lặp lại, nên lượt đầu có thể bắt đầu nghe từ giữa câu.
      for (v.tries = 1; v.tries < 6; v.tries++) {
        const from = Date.now(); await click('talk'); await until(async () => /Đang nghe/.test(await talking() || ''), 5000); await wait(500); await shot('dang-nghe');
        v.heard = await until(async () => !/Đang nghe/.test(await talking() || ''), 15000); await until(async () => (await talking()) === null || /Không nghe|dừng/.test(await talking()), 20000); v.words = await js(`document.getElementById('query').value`); v.other = await text('heard'); v.took = +((Date.now() - from) / 1000).toFixed(1);
        if (!WORDS || clean(v.words) === clean(WORDS)) break; await wait(1500 * v.tries);
      }
      await until(async () => (await titles()).length, 60000); await wait(300); await shot('nghe-xong'); v.micOk = !WORDS || clean(v.words) === clean(WORDS);
    } else v.mic = 'không có micro';
    // 5. Điện thoại: gửi đoạn ghi âm qua trang https
    const call = () => new Promise((ok, no) => { const q = https.request({ host: '127.0.0.1', port: state.phone.secure, path: '/api/hear', method: 'POST', rejectUnauthorized: false, headers: { 'X-Kara': settings.token } }, (r) => { let s = ''; r.on('data', (d) => { s += d; }); r.on('end', () => ok({ status: r.statusCode, ...JSON.parse(s) })); }); q.on('error', no); q.end(fs.readFileSync(VOICE)); });
    const from = Date.now(); v.phone = await call().catch((e) => ({ error: e.message })); v.phoneMs = Date.now() - from; v.secure = state.phone.secure;
    v.ok = !!(v.ready && v.micOk !== false && v.phone.status === 200 && (WORDS ? clean(v.phone.text) === clean(WORDS) : v.phone.text));
  }
  results.finished = new Date().toISOString(); t.ok = p.ok && w.ok && b.ok && v.ok; k.save(); console.log(JSON.stringify(t, null, 1));
  return t.ok;
};
