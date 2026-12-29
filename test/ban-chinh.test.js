// Các phần thêm cho bản chính: xoay vòng, danh sách riêng, thư mục nhạc, chuyển đổi, độ to, tông, PIN, sao lưu.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { createQueue } = require('../lib/queue'), { createLibrary, keyOf } = require('../lib/library'), { createFolder, readName } = require('../lib/folder'), { createConverter, playable } = require('../lib/converter');
const { measure, gainFor, GOAL } = require('../lib/loudness'), { shiftFor } = require('../lib/tone'), { createRemote } = require('../lib/remote'), backup = require('../lib/backup'), { createSounds } = require('../lib/sounds'), { createAdvice } = require('../lib/search');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'karapc-'));
const song = (id, by) => ({ type: 'youtube', id: id.padEnd(11, 'x'), title: id, by });

test('xoay vòng: mỗi người một bài, ai chưa hát được lên trước, người vào muộn không hát bù', () => {
  const q = createQueue(), who = () => q.list().map((i) => i.by).join('');
  for (const [id, by] of [['a1', 'A'], ['a2', 'A'], ['a3', 'A'], ['b1', 'B']]) q.add(song(id, by));
  assert.equal(who(), 'AAAB');
  q.setFair(true); assert.equal(who(), 'ABAA');
  q.add(song('c1', 'C')); assert.equal(who(), 'ABCAA');
  q.take(); q.take(); q.take(); q.take(); // A B C A: đang ở vòng 2
  q.add(song('d1', 'D')); q.add(song('d2', 'D')); assert.equal(who(), 'DAD');
  q.add(song('b2', 'B')); assert.equal(who(), 'DBAD');
});
test('hàng chờ: kéo tới đúng chỗ, chỗ sai thì bỏ qua', () => {
  const q = createQueue(), ids = () => q.list().map((i) => i.title).join(''), a = q.add(song('a')); q.add(song('b')); q.add(song('c'));
  assert.ok(q.place(a.qid, 2)); assert.equal(ids(), 'bca');
  assert.ok(!q.place(a.qid, 9) && !q.place(a.qid, NaN) && !q.place(99, 0)); assert.equal(ids(), 'bca');
});
test('danh sách riêng: tạo, thêm, bỏ, đổi tên, xóa, và còn nguyên khi mở lại', () => {
  const file = path.join(temp(), 'a.json'), lib = createLibrary({ file }), id = lib.makeList(' Bài của Lan ', [song('a')]);
  assert.equal(lib.makeList('bài của lan', [song('b')]), id); lib.putIn(id, song('b'), true); lib.putIn(id, song('c'), true); lib.putIn(id, song('a'), false);
  assert.deepEqual(createLibrary({ file }).songsIn(id).map((s) => s.title), ['b', 'c']); assert.deepEqual(lib.inLists(song('c')), [id]);
  lib.renameList(id, 'Lan'); assert.equal(lib.lists()[0].name, 'Lan'); assert.throws(() => lib.makeList('  ')); lib.dropList(id); assert.equal(lib.lists().length, 0); assert.throws(() => lib.songsIn(id));
});
test('xếp hạng theo người và theo bài lấy điểm cao nhất', () => {
  const lib = createLibrary({ file: path.join(temp(), 'a.json') });
  for (const [title, by, score] of [['Diễm Xưa', 'Lan', 80], ['Diễm xưa', 'Minh', 92], ['Hạ Trắng', 'lan', 85], ['Hạ Trắng', '', 99]]) lib.addScore({ title, by, score, level: 'de' });
  assert.deepEqual(lib.top('nguoi').map((x) => [x.by, x.score, x.times, x.average]), [['Minh', 92, 1, 92], ['lan', 85, 2, 83]]);
  assert.deepEqual(lib.top('bai').map((x) => [x.title, x.score, x.times]), [['Hạ Trắng', 99, 2], ['Diễm xưa', 92, 2]]);
});
test('đọc tên bài, ca sĩ và tông từ tên file', () => {
  for (const [f, title, channel] of [['50123 - Diễm Xưa - Khánh Ly (Karaoke Tone Nam).mp4', 'Diễm Xưa (Karaoke tone nam)', 'Khánh Ly'], ['Khánh Ly - Diễm Xưa.avi', 'Diễm Xưa', 'Khánh Ly'], ['01. Ha_Trang.mpg', 'Ha Trang', ''], ['7 Years.mkv', '7 Years', ''], ['999 Đoá Hồng.dat', '999 Đoá Hồng', '']])
    assert.deepEqual(readName('/nhac/' + f), { title, channel }, f);
});
test('mở thư mục: chỉ lấy video và nhạc, kể cả thư mục con, không đi ra ngoài thư mục', async () => {
  const dir = temp(), f = createFolder(); fs.mkdirSync(path.join(dir, 'a', 'b'), { recursive: true });
  for (const x of ['x.mp4', 'a/y.avi', 'a/b/z.mp3', 'a/doc.txt', '.an.mp4']) fs.writeFileSync(path.join(dir, x), '');
  await f.open(dir); assert.deepEqual(f.list().map((s) => s.title), ['x', 'y', 'z']); assert.equal(f.view().count, 3);
  assert.ok(f.list().every((s) => !('url' in s))); assert.equal(f.get(f.list()[0].key).url, path.join(dir, 'x.mp4'));
  await f.open(path.join(dir, 'khong-co')); assert.ok(f.view().missing && !f.view().count);
});
test('file đọc thẳng được thì không chuyển đổi, file lạ thì đổi một lần rồi dùng lại', async () => {
  const dir = temp(), file = path.join(dir, 'a.avi'), mp4 = path.join(dir, 'b.mp4'); let runs = 0, info = { duration: 10, vcodec: 'mpeg4', pixels: 'yuv420p', acodec: 'mp3' };
  const tools = { ensure: async () => {}, ffmpeg: () => 'x', probe: async (f) => (f === mp4 ? { ...info, vcodec: 'h264', acodec: 'aac' } : info), convert: async (args) => { runs++; if (args.includes('h264_nvenc')) throw new Error('không có card'); fs.writeFileSync(args.at(-1), 'video'); } };
  const c = createConverter({ dir, tools }); fs.writeFileSync(file, 'a'); fs.writeFileSync(mp4, 'b');
  assert.equal(await c.open('k2', mp4), mp4); assert.equal(runs, 0);
  const waits = []; const [one, two] = await Promise.all([c.open('k1', file, { onWait: () => waits.push(1) }), c.open('k1', file)]);
  assert.equal(one, two); assert.equal(runs, 2); assert.equal(waits.length, 1); assert.equal(await c.open('k1', file), one); assert.equal(runs, 2);
  fs.writeFileSync(file, 'đã thay file khác'); await c.open('k1', file); assert.equal(runs, 4); assert.equal(c.list().length, 1); assert.ok(c.remove('k1')); assert.equal(c.list().length, 0);
  assert.ok(!playable('x.mkv', { vcodec: 'hevc', acodec: 'aac' }) && !playable('x.mp4', { vcodec: 'h264', pixels: 'yuv444p', acodec: 'aac' }) && playable('x.mp3', { vcodec: null, acodec: 'mp3' }));
  info = null; await assert.rejects(c.open('k3', path.join(dir, 'khong-co.avi')), /không còn/); fs.writeFileSync(path.join(dir, 'h.avi'), ''); await assert.rejects(c.open('k4', path.join(dir, 'h.avi')), /hỏng/);
});
test('độ to: bài to bị hạ cho bằng bài vừa, bài nhỏ để nguyên, đoạn im không tính', () => {
  const rate = 11025, tone = (amp, quiet = 0) => Int16Array.from({ length: rate * 20 }, (_, i) => (i < rate * quiet ? 0 : Math.round(amp * 32767 * Math.sin((2 * Math.PI * 440 * i) / rate))));
  const loud = measure(tone(0.7), rate), low = measure(tone(0.07), rate); assert.ok(Math.abs(loud - low - 20) < 0.3); assert.ok(Math.abs(measure(tone(0.7, 10), rate) - loud) < 0.3);
  assert.ok(Math.abs(loud + 20 * Math.log10(gainFor(loud)) - GOAL) < 0.1); assert.equal(gainFor(low), 1); assert.equal(gainFor(null), 1); assert.equal(measure(new Int16Array(rate * 5), rate), null);
});
test('tông nam, tông nữ: theo tên bài, theo nốt ca sĩ hát, không rõ thì nói không rõ', () => {
  assert.equal(shiftFor('nam', 'Diễm Xưa Karaoke Tone Nam'), 0); assert.equal(shiftFor('nu', 'Diễm Xưa Karaoke Tone Nam'), -5); assert.equal(shiftFor('nam', 'Diễm Xưa Tone Nữ'), 5);
  const notes = (m) => Array.from({ length: 40 }, (_, i) => [i, 0.5, m + (i % 5) - 2]); assert.equal(shiftFor('nu', 'Diễm Xưa', notes(64)), 0); assert.equal(shiftFor('nam', 'Diễm Xưa', notes(64)), 5); assert.equal(shiftFor('nam', 'Diễm Xưa', notes(69)), 0);
  assert.equal(shiftFor('nam', 'Diễm Xưa'), null); assert.equal(shiftFor('nam', 'Diễm Xưa tone nam nữ'), null);
});
test('điện thoại: khách không có quyền chủ phòng, nhập sai PIN nhiều lần thì phải chờ', async () => {
  let guest = true, now = 0; const seen = [], r = createRemote({ root: path.join(__dirname, '..'), token: 'ma', pin: '2468', guestMode: () => guest, now: () => now, snapshot: () => ({}), act: (c, from) => { seen.push(from); return {}; }, search: async () => [] }), port = await r.listen(0, '127.0.0.1');
  const call = async (where, body, more = {}) => (await fetch(`http://127.0.0.1:${port}/api/${where}`, { method: 'POST', headers: { 'X-Kara': 'ma', 'X-May': 'may-1', ...more }, body: JSON.stringify(body) })).json();
  await call('act', { name: 'skip' }); const { key } = await call('host', { pin: '2468' }); await call('act', { name: 'skip' }, { 'X-Chu': key }); await call('act', { name: 'skip' }, { 'X-Chu': key + 'x' });
  assert.deepEqual(seen, [{ phone: 'may-1', host: false }, { phone: 'may-1', host: true }, { phone: 'may-1', host: false }]);
  for (let i = 0; i < 5; i++) assert.match((await call('host', { pin: String(i) })).error, /chưa đúng/);
  assert.match((await call('host', { pin: '2468' })).error, /nhiều lần/); now = 61000; assert.ok((await call('host', { pin: '2468' })).key);
  r.setPin('1357'); assert.equal((await call('host', {}, { 'X-Chu': key })).host, false); guest = false; assert.equal((await call('host', {})).host, true); r.close();
});
test('sao lưu rồi khôi phục: gộp thêm, không mất gì, không kèm thứ cần giữ kín', () => {
  const a = createLibrary({ file: path.join(temp(), 'a.json') }), b = createLibrary({ file: path.join(temp(), 'b.json') });
  a.sung(song('a')); a.favorite(song('a'), true); a.makeList('Lan', [song('c')]); a.addScore({ title: 'a', by: 'Lan', score: 90, level: 'de' });
  const text = backup.pack({ level: 'de', token: 'bi-mat', pin: '2468', tokenAt: 1 }, a); assert.ok(!/bi-mat|2468/.test(text));
  b.sung(song('b')); b.addScore({ title: 'b', by: 'Hoa', score: 70, level: 'de' }); const data = backup.unpack('\ufeff' + text); b.merge(data.library); b.merge(data.library);
  assert.deepEqual(data.settings, { level: 'de' }); assert.deepEqual(b.list('sung').map((s) => s.title).sort(), ['a', 'b']); assert.ok(b.isFavorite(song('a'))); assert.equal(b.lists()[0].count, 1); assert.equal(b.board(0).length, 2);
  for (const bad of ['', '[]', '{"app":"khac"}', '{"app":"KaraPC","v":9,"library":{}}']) assert.throws(() => backup.unpack(bad));
  b.merge({ songs: { __proto__: { x: 1 }, 'la!': {}, khong: null }, scores: 'x', lists: [null, { name: 5 }] }); assert.equal(b.list('sung').length, 2);
});
test('tiếng và ảnh cổ vũ trùng tên thì chung một nút, tên lạ thì không mở', () => {
  const folder = path.join(temp(), 'tieng'); fs.mkdirSync(folder); for (const f of ['Tuyet.mp3', 'tuyet.gif', 'Do.png', 'x.exe']) fs.writeFileSync(path.join(folder, f), 'a');
  const s = createSounds({ folder, server: { addMedia: (f) => '/media/' + path.basename(f) } }); assert.deepEqual(s.list().map((x) => [x.label, x.image]), [['Do', true], ['Tuyet', true]]);
  assert.deepEqual(s.open('tep:Tuyet.mp3'), { url: '/media/Tuyet.mp3', image: '/media/tuyet.gif' }); assert.deepEqual(s.open('tep:Do.png'), { url: null, image: '/media/Do.png' }); assert.equal(s.open('tep:../x.mp3'), null); assert.equal(s.open('tep:x.exe'), null);
});
test('gợi ý: trộn từ nhiều bài, bỏ bài đã hát và bài trùng tên, không có danh sách thì tìm theo ca sĩ', async () => {
  const entry = (id, title) => ({ id: id.padEnd(11, 'x'), title, duration: 200 }), lists = { a: [entry('a', 'Bài A'), entry('m1', 'Hạ Trắng Karaoke'), entry('old', 'Cát Bụi')], b: [entry('m2', 'Hạ Trắng Karaoke Tone Nữ'), entry('m3', 'Biển Nhớ Karaoke'), entry('m4', 'Nắng Thủy Tinh'), entry('m5', 'Rừng Xưa')], c: [] }; const calls = [];
  const tools = { ensure: async () => {}, yt: async (args) => { calls.push(args.at(-1)); return JSON.stringify({ entries: lists[args.at(-1).match(/RD(.)/)[1]] }); } };
  const advise = createAdvice({ tools, search: async (who) => [{ id: 'who', title: `Riêng của ${who}`, duration: 200 }] }), seeds = ['a', 'b', 'c'].map((x) => ({ id: x.padEnd(11, 'x'), title: x }));
  const titles = (await advise(seeds, { skip: (s) => s.id.startsWith('old'), singer: () => 'Khánh Ly' })).map((s) => s.title); assert.ok(titles.includes('Biển Nhớ Karaoke') && titles.includes('Riêng của Khánh Ly') && !titles.includes('Cát Bụi')); assert.equal(titles.filter((x) => /Hạ Trắng/.test(x)).length, 1);
  await advise(seeds); assert.equal(calls.length, 3);
});
void keyOf;
