const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createDownloader } = require('../lib/downloader');
const { createSplitter } = require('../lib/split');
const { createLibrary } = require('../lib/library');
const { createShelf } = require('../lib/shelf');
const HOUR = 3600e3, GB = 1e9, id = (c) => c.repeat(11), [A, B, C] = ['a', 'b', 'c'].map(id);

// Ba video tải cách nhau một giờ, A tải trước. B có thêm phần đã tách giọng.
function setup({ keep = 24, room = 0, bytes = 100e6 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kho-')), cache = path.join(dir, 'video-tam'), split = path.join(dir, 'tach-giong'), t0 = 1_800_000_000_000, clock = { t: t0 + 2 * HOUR }, now = () => clock.t;
  fs.mkdirSync(cache); fs.mkdirSync(split);
  [A, B, C].forEach((x) => fs.writeFileSync(path.join(cache, x + '.mp4'), 'x'));
  fs.writeFileSync(path.join(cache, 'danh-sach.json'), JSON.stringify(Object.fromEntries([A, B, C].map((x, i) => [x, { title: 'Bài ' + x[0], at: t0 + i * HOUR, bytes }]))));
  for (const end of ['nhac.m4a', 'giong.m4a', 'not.json']) { const f = path.join(split, `${B}.${end}`); fs.writeFileSync(f, end === 'not.json' ? '[]' : 'xx'); fs.utimesSync(f, (t0 + HOUR) / 1000, (t0 + HOUR) / 1000); }
  const tools = { tools: dir, ensure: async () => {}, refresh: async () => {}, ffmpeg: () => null }, set = { keep, room }, busy = new Set();
  const downloader = createDownloader({ dir, tools, now }), splitter = createSplitter({ dir, tools, now }), library = createLibrary({ file: path.join(dir, 'tv.json'), now });
  const shelf = createShelf({ downloader, splitter, library, limits: () => set, busy: () => busy, now });
  return { dir, split, t0, clock, set, busy, downloader, splitter, library, shelf, ids: () => shelf.list().map((x) => x.key).sort() };
}
test('danh sách gộp video với phần đã tách giọng, bài hát gần đây đứng trước', () => {
  const s = setup();
  assert.deepStrictEqual(s.shelf.list().map((x) => [x.key, x.bytes, x.video, x.split]), [[C, 100e6, true, false], [B, 100e6 + 6, true, true], [A, 100e6, true, false]]);
  s.clock.t += 1000; s.shelf.touch(A);
  assert.strictEqual(s.shelf.list()[0].key, A);
  assert.deepStrictEqual(s.shelf.summary(), { count: 3, bytes: 300e6 + 6, last: s.clock.t });
});
test('quá thời gian giữ thì tự xóa, hát lại thì tính lại từ đầu, đặt 0 là không tự xóa', () => {
  const s = setup();
  s.clock.t = s.t0 + 24 * HOUR - 1;
  assert.strictEqual(s.shelf.tidy().count, 0);
  s.shelf.touch(A);
  s.clock.t = s.t0 + 25 * HOUR; // B tới hạn, cả phần đã tách giọng
  assert.strictEqual(s.shelf.tidy().count, 1);
  assert.deepStrictEqual(s.ids(), [A, C]);
  assert.deepStrictEqual(fs.readdirSync(s.split), []);
  s.set.keep = 0; s.clock.t += 1000 * HOUR;
  assert.strictEqual(s.shelf.tidy().count, 0);
  s.set.keep = 72;
  assert.strictEqual(s.shelf.tidy().count, 2);
});
test('lần đầu mở bản mới thì bài tải từ trước được giữ thêm đủ thời gian', () => {
  const s = setup();
  s.clock.t = s.set.from = s.t0 + 50 * HOUR;
  assert.strictEqual(s.shelf.tidy().count, 0);
  s.clock.t += 24 * HOUR - 1; s.shelf.touch(A);
  assert.strictEqual(s.shelf.tidy().count, 0);
  s.clock.t += 1;
  assert.strictEqual(s.shelf.tidy().count, 2);
  assert.deepStrictEqual(s.ids(), [A]);
});
test('vượt dung lượng thì xóa bài lâu chưa hát nhất trước, vừa đủ thì dừng', () => {
  const s = setup({ room: 5, bytes: 2 * GB });
  s.shelf.touch(A);
  assert.strictEqual(s.shelf.tidy().count, 1);
  assert.deepStrictEqual(s.ids(), [A, C]);
  s.set.room = 1; s.busy.add(A);
  s.shelf.tidy();
  assert.deepStrictEqual(s.ids(), [A], 'bài đang chờ hát được giữ dù vượt mức');
});
test('phần tách giọng đang bị giữ thì không mất video, và không xóa thừa bài khác', () => {
  const s = setup({ room: 5, bytes: 2 * GB }), real = s.splitter.remove;
  s.splitter.touch(B); s.clock.t += HOUR; s.shelf.touch(A); s.shelf.touch(C); // B cũ nhất
  assert.deepStrictEqual(s.shelf.preview({ room: 5 }), { count: 1, bytes: 2 * GB + 6 });
  assert.deepStrictEqual(s.shelf.preview({ room: 0 }), { count: 0, bytes: 0 });
  s.splitter.remove = () => false;
  assert.deepStrictEqual(s.shelf.remove([B]), { count: 0, bytes: 0, kept: 1 });
  assert.ok(s.downloader.cached(B), 'video phải còn nguyên');
  s.splitter.remove = real;
  assert.strictEqual(s.shelf.tidy().count, 1);
  assert.deepStrictEqual(s.ids(), [A, C]);
});
test('xóa nhiều bài một lúc, chừa bài đang phát', () => {
  const s = setup();
  s.busy.add(C);
  assert.deepStrictEqual(s.shelf.remove([A, B, C, 'la']), { count: 2, bytes: 200e6 + 6, kept: 1 });
  assert.deepStrictEqual(s.ids(), [C]);
  assert.strictEqual(s.shelf.list()[0].busy, true);
  assert.deepStrictEqual(fs.readdirSync(s.split), []);
});
test('file trên máy đã tách giọng vẫn quản lý được, lấy tên từ danh sách đã hát', () => {
  const s = setup(), song = { type: 'file', url: '/nhac/a.mp4', title: 'Bài ở nhà' };
  s.library.sung(song);
  const key = s.library.keyOf(song);
  for (const end of ['nhac.m4a', 'giong.m4a', 'not.json']) fs.writeFileSync(path.join(s.split, `${key}.${end}`), 'x');
  const x = s.shelf.list().find((v) => v.key === key);
  assert.deepStrictEqual([x.title, x.video, x.split], ['Bài ở nhà', false, true]);
  assert.strictEqual(s.shelf.remove([key]).count, 1);
  assert.ok(!s.ids().includes(key));
});
// ---------- File danh sách bị hỏng ----------
const reopen = (s) => createDownloader({ dir: s.dir, tools: { ensure: async () => {}, ffmpeg: () => null }, now: () => s.clock.t });
const left = (s) => fs.readdirSync(path.join(s.dir, 'video-tam')).filter((f) => f.endsWith('.mp4')).length;
for (const [name, spoil] of [['rỗng', () => ''], ['cụt', (t) => t.slice(0, 60)], ['toàn số 0', (t) => '\0'.repeat(t.length)]]) {
  test(`danh sách video ${name} thì không mất video nào`, () => {
    const s = setup(), file = path.join(s.dir, 'video-tam', 'danh-sach.json');
    fs.writeFileSync(file, spoil(fs.readFileSync(file, 'utf8')));
    const d = reopen(s); d.sweep();
    assert.strictEqual(left(s), 3);
    assert.strictEqual(d.list().length, 3);
    assert.strictEqual(reopen(s).list().length, 3, 'danh sách đã được ghi lại');
    s.library.sung({ type: 'youtube', id: A, title: 'Tên trong bài đã hát' });
    const shelf = createShelf({ downloader: d, splitter: s.splitter, library: s.library, limits: () => ({ keep: 24, room: 0 }), now: () => s.clock.t });
    assert.strictEqual(shelf.tidy().count, 0);
    assert.strictEqual(shelf.list().find((x) => x.key === A).title, 'Tên trong bài đã hát');
  });
}
test('danh sách hỏng thì lấy lại tên bài từ bản liền trước, file dở dang vẫn được dọn', () => {
  const s = setup(), dir = path.join(s.dir, 'video-tam'), file = path.join(dir, 'danh-sach.json');
  s.downloader.touch(A); s.downloader.touch(B);
  fs.writeFileSync(file, '{"aaa');
  for (const f of [id('d') + '.v.part', id('d') + '.xong.mp4', id('d') + '.f137.mp4']) fs.writeFileSync(path.join(dir, f), 'x');
  const d = reopen(s); d.sweep();
  assert.deepStrictEqual(d.list().map((x) => x.title).sort(), ['Bài a', 'Bài b', 'Bài c']);
  assert.strictEqual(left(s), 3);
  assert.ok(!fs.readdirSync(dir).some((f) => f.startsWith(id('d'))));
});
