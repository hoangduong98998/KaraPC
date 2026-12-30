const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { createLibrary, matches } = require('../lib/library');
const file = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kara-')), 'thu-vien.json');
const yt = (id, title) => ({ type: 'youtube', id, title, channel: 'Kênh', duration: 200 });

test('bài đã hát xếp mới nhất trước, đếm số lần, còn nguyên khi mở lại', () => {
  const f = file(); let t = 1000;
  const lib = createLibrary({ file: f, now: () => t++ });
  lib.sung(yt('AAAAAAAAAAA', 'Diễm Xưa')); lib.sung(yt('BBBBBBBBBBB', 'Cát Bụi')); lib.sung(yt('AAAAAAAAAAA', 'Diễm Xưa'));
  lib.sung({ type: 'file', url: 'D:\\Nhac\\ha trang.mp4', title: 'Hạ Trắng' });
  const again = createLibrary({ file: f });
  assert.deepStrictEqual(again.list('sung').map((s) => [s.title, s.times]), [['Hạ Trắng', 1], ['Diễm Xưa', 2], ['Cát Bụi', 1]]);
  assert.strictEqual(again.list('sung')[0].url, undefined, 'không lộ đường dẫn trên máy cho điện thoại');
  assert.strictEqual(again.get(again.list('sung')[0].key).url, 'D:\\Nhac\\ha trang.mp4');
  assert.strictEqual(again.get('__proto__'), null);
});

test('yêu thích thêm và bỏ được, bài chưa hát không nằm trong bài đã hát', () => {
  const lib = createLibrary({ file: file() }), song = yt('AAAAAAAAAAA', 'Diễm Xưa');
  lib.favorite(song, true);
  assert.ok(lib.isFavorite(song));
  assert.strictEqual(lib.list('favorite').length, 1); assert.strictEqual(lib.list('sung').length, 0);
  lib.favorite(song, false);
  assert.strictEqual(lib.list('favorite').length, 0);
});

test('tìm không dấu và bằng chữ cái đầu', () => {
  const s = { title: 'Ngày Tết Quê Em | Karaoke', channel: 'Đồng Dao' };
  for (const q of ['ngay tet', 'Quê ngày', 'ntqe', 'dong dao', '']) assert.ok(matches(s, q), q);
  for (const q of ['xuan', 'qnt', 'n']) assert.strictEqual(matches({ title: 'Mưa' }, q), false, q);
});

test('xếp hạng theo buổi, sửa tên, xóa điểm', () => {
  let t = 100; const lib = createLibrary({ file: file(), now: () => t++ });
  lib.addScore({ title: 'Buổi trước', score: 99, level: 'vua' });
  const since = t;
  assert.deepStrictEqual([lib.addScore({ title: 'A', by: 'Lan', score: 80, level: 'vua' }, since)].map((r) => [r.rank, r.total])[0], [1, 1]);
  const b = lib.addScore({ title: 'B', score: 90, level: 'vua' }, since);
  assert.deepStrictEqual([b.rank, b.total], [1, 2]);
  assert.strictEqual(lib.addScore({ title: 'C', score: 80, level: 'vua' }, since).rank, 3, 'bằng điểm thì người hát trước đứng trên');
  lib.nameScore(b.n, '  Hoàng  '); assert.strictEqual(lib.board(since)[0].by, 'Hoàng');
  assert.ok(lib.rescore(b.n, 97)); assert.strictEqual(lib.board(since)[0].score, 97); assert.ok(!lib.rescore(999, 50)); // chấm lại khi bản đối chứng về muộn
  assert.deepStrictEqual(lib.names().sort(), ['Hoàng', 'Lan']);
  lib.removeScore(b.n); assert.deepStrictEqual(lib.board(since).map((s) => s.title), ['A', 'C']);
});

test('file hỏng thì bắt đầu lại, không làm dừng phần mềm', () => {
  const f = file(); fs.writeFileSync(f, '{hỏng');
  assert.deepStrictEqual(createLibrary({ file: f }).list('sung'), []);
});

test('buổi mới: nghỉ hát quá 6 tiếng thì sang buổi khác, tính theo lần hát gần nhất', () => {
  const H = 3600e3, GAP = 6 * H; let t = 1e12;
  const lib = createLibrary({ file: file(), now: () => t }), start = t;
  lib.addScore({ title: 'A', by: 'Lan', score: 80 }); t += 5 * H; lib.sung(yt('AAAAAAAAAAA', 'B')); // hát mà không chấm điểm vẫn tính là đang hát
  t += 5 * H; assert.strictEqual(lib.sessionStart(start, GAP), start, 'mới nghỉ 5 tiếng');
  t += 2 * H; assert.strictEqual(lib.sessionStart(start, GAP), t, 'nghỉ 7 tiếng');
  lib.addScore({ title: 'C', by: 'Minh', score: 90 }); const second = t; t += H;
  assert.strictEqual(lib.sessionStart(start, GAP), second, 'mở lại phần mềm thì tìm đúng lúc bắt đầu buổi đang dở');
  assert.deepStrictEqual(lib.board(second).map((s) => s.by), ['Minh']); assert.strictEqual(lib.board(0).length, 2);
});
test('xóa hết điểm, và nối tên giữa điểm với bản thu', () => {
  const f = file(), lib = createLibrary({ file: f });
  const a = lib.addScore({ title: 'A', by: '', score: 80, take: 'r1' }), b = lib.addScore({ title: 'B', by: 'Lan', score: 70, take: 'r2' }), c = lib.addScore({ title: 'B', by: 'Minh', score: 75, take: 'r2' }), d = lib.addScore({ title: 'C', by: '', score: 60 });
  assert.deepStrictEqual(lib.nameScore(a.n, 'Hoa'), { take: 'r1', names: ['Hoa'] }); assert.deepStrictEqual(lib.nameScore(b.n, 'Mai'), { take: 'r2', names: ['Mai', 'Minh'] });
  assert.strictEqual(lib.nameScore(d.n, 'X'), null); assert.strictEqual(lib.nameScore(99, 'X'), null);
  lib.nameTake('r1', 'Tú'); lib.nameTake('r2', 'Cả hai');
  const by = () => Object.fromEntries(lib.board(0).map((s) => [s.n, s.by])); assert.deepStrictEqual(by(), { [a.n]: 'Tú', [b.n]: 'Mai', [c.n]: 'Minh', [d.n]: 'X' });
  assert.strictEqual(lib.countScores(), 4); assert.strictEqual(lib.clearScores(), 4); assert.strictEqual(createLibrary({ file: f }).countScores(), 0);
});
