// Hai người cùng hát một bài: tên, lượt trong hàng chờ, điểm, bản thu. Và bấm vào hình để chọn bài mà không nhầm với vuốt.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), root = path.join(import.meta.dirname, '..');
const { pair, both, chose } = require('../lib/people'), { createQueue } = require('../lib/queue'), { createLibrary } = require('../lib/library'), { createRecordings } = require('../lib/record'), { createRemote, newToken } = require('../lib/remote');
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hai-')), wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('tên một hoặc hai người: bỏ khoảng trắng, dồn lên ô đầu, trùng tên thì là một người', () => {
  assert.deepEqual(pair('  Lan  Anh ', 'Minh'), { by: 'Lan Anh', by2: 'Minh' });
  assert.deepEqual(pair('', 'Minh'), { by: 'Minh', by2: '' });
  assert.deepEqual(pair('Lan', 'LAN'), { by: 'Lan', by2: '' });
  assert.deepEqual(pair(undefined, null), { by: '', by2: '' });
  assert.deepEqual(pair('x'.repeat(99), 'y'.repeat(99)), { by: 'x'.repeat(24), by2: 'y'.repeat(24) });
  assert.deepEqual([both({ by: 'Lan', by2: 'Minh' }), both({ by: 'Lan', by2: '' }), both({}), both(null)], ['Lan và Minh', 'Lan', '', '']);
  assert.deepEqual([chose({ by: 'Lan', by2: 'Minh' }), chose({ by: 'Lan' }), chose({ by: '' })], ['Lan và Minh cùng hát', 'Lan chọn', '']);
});

test('hàng chờ xoay vòng: bài hai người tính một lượt cho cả hai', () => {
  const q = createQueue(), order = () => q.list().map((i) => i.title).join(' '); q.setFair(true);
  q.add({ title: 'chung', by: 'Lan', by2: 'Minh' }); q.add({ title: 'lan', by: 'Lan' }); q.add({ title: 'minh', by: 'minh' });
  q.add({ title: 'hoa', by: 'Hoa' }); assert.equal(order(), 'chung hoa lan minh', 'Lan và Minh đã có một lượt, Hoa chưa có nên lên trước');
  q.take(); q.take(); q.add({ title: 'tu', by: 'Tú', by2: 'Hoa' }); assert.equal(order(), 'lan minh tu', 'Hoa vừa hát nên bài hát cùng Tú là lượt hai của Hoa');
});

test('ghi lại người hát của bài đang chờ và bài đang hát, chỗ trong hàng giữ nguyên', () => {
  let changes = 0; const q = createQueue({ onChange: () => changes++ }), a = q.add({ title: 'A', by: 'Lan' }), b = q.add({ title: 'B', by: 'Lan' }), c = q.add({ title: 'C', by: 'Hoa' }), from = changes;
  assert.deepEqual([q.sing(b.qid, 'Tú', 'Nam').by2, b.turn], ['Nam', 1]); assert.equal(q.sing(999, 'X'), null); assert.equal(changes, from + 1);
  assert.deepEqual(q.list().map((i) => i.title), ['A', 'B', 'C']);
  q.take(); q.sing(a.qid, 'Lan', 'Hoa'); assert.deepEqual([q.current().by, q.current().by2], ['Lan', 'Hoa']);
  q.setFair(true); assert.deepEqual([b.turn, c.turn], [1, 2], 'Hoa đang hát cùng nên bài của Hoa là lượt hai');
});

test('điểm hai người: xếp hạng cho cả hai, sửa tên ở điểm hay ở bản thu đều khớp', () => {
  const f = path.join(folder(), 'thu-vien.json'), lib = createLibrary({ file: f });
  const a = lib.addScore({ title: 'A', by: 'Lan', by2: 'Minh', score: 90, take: 'r1' }), solo = lib.addScore({ title: 'B', by: 'Lan', score: 80 });
  assert.deepEqual(lib.top('nguoi').map((x) => [x.by, x.score, x.mate || '']), [['Minh', 90, 'Lan'], ['Lan', 90, 'Minh']], 'cùng 90 điểm thì ai có điểm trung bình cao hơn đứng trên');
  assert.equal(lib.top('bai')[0].by, 'Lan và Minh'); assert.deepEqual(lib.names().sort(), ['Lan', 'Minh']);
  assert.deepEqual(lib.nameScore(a.n, 'Lan', 'Tú'), { take: 'r1', names: ['Lan', 'Tú'] }); lib.nameTake('r1', 'Hoa', 'Nam');
  const names = (l) => l.board(0).map((s) => [s.by, s.by2 || '']); assert.deepEqual(names(lib), [['Hoa', 'Nam'], ['Lan', '']]);
  lib.nameScore(a.n, 'Hoa'); assert.deepEqual(names(lib)[0], ['Hoa', ''], 'bỏ người thứ hai được'); lib.nameScore(solo.n, 'Lan', 'Hoa');
  assert.deepEqual(names(createLibrary({ file: f })), [['Hoa', ''], ['Lan', 'Hoa']], 'còn nguyên khi mở lại');
  lib.addScore({ title: 'C', by: 'Đội 1', score: 70, take: 'r2' }); lib.addScore({ title: 'C', by: 'Đội 2', score: 60, take: 'r2' }); lib.nameTake('r2', 'Mai', 'Bình');
  assert.deepEqual(names(lib).slice(2), [['Mai', ''], ['Bình', '']], 'thi hát: mỗi bên một tên');
});

test('bản thu mang tên cả hai, trong danh sách và trong tên file', async () => {
  const dir = folder(); let args = []; const r = createRecordings({ dir, folder: path.join(dir, 'nhac'), tools: { runFfmpeg: async (a) => { args = a; fs.writeFileSync(a.at(-1), 'x'); } } }), second = new Int16Array(3 * 8000).fill(900);
  const id = r.begin({ title: 'Hạ Trắng', by: 'Lan', by2: 'Minh', rate: 8000 }); for (let s = 0; s < 20; s++) r.chunk(id, second.buffer); r.end(id); for (let i = 0; i < 500 && !r.list().length; i++) await wait(10);
  assert.deepEqual([r.list()[0].by, r.list()[0].by2], ['Lan', 'Minh']);
  assert.match((await r.mix(id)).name, /^Hạ Trắng - Lan và Minh \d{4}-/); assert.ok(args.includes('artist=Lan và Minh'));
  r.name(id, 'Lan', 'Minh'); assert.equal(r.list()[0].renamed, false, 'tên không đổi thì thôi'); r.name(id, 'Lan', ''); assert.deepEqual([r.list()[0].by2 || '', r.list()[0].renamed], ['', true]);
  const again = await r.mix(id); assert.match(again.name, /^Hạ Trắng - Lan \d{4}-/); assert.deepEqual(fs.readdirSync(path.join(dir, 'nhac')), [again.name]); fs.rmSync(dir, { recursive: true, force: true });
});

test('trang điện thoại lấy được mọi file mà nó cần', async () => {
  const r = createRemote({ root, token: newToken(), snapshot: () => ({}), act: () => ({}), search: async () => ({ songs: [] }) }), at = `http://127.0.0.1:${await r.listen(0, '127.0.0.1')}`;
  const seen = new Set(), get = async (p) => { if (seen.has(p)) return; seen.add(p); const a = await fetch(at + p); assert.equal(a.status, 200, p); if (!p.endsWith('.js')) return; const text = await a.text(); for (const [, q] of text.matchAll(/from '(\.\/[\w./-]+)'/g)) await get(new URL(q, at + p).pathname); };
  await get('/remote.js'); r.close(); assert.ok(seen.has('/tap.js') && seen.has('/singers.js'));
});

test('bấm vào hình: chuột luôn chọn, ngón tay phải chạm tại chỗ khi trang đang đứng yên', async (t) => {
  const page = {}; let clock = 1000; t.mock.method(performance, 'now', () => clock); globalThis.addEventListener = (name, fn) => { page[name] = fn; };
  const { onTap } = await import('../ui/tap.js'); delete globalThis.addEventListener;
  const on = {}; let picked = 0; onTap({ addEventListener: (name, fn) => { on[name] = fn; } }, () => picked++);
  const send = (type, x = 50, y = 50, more = {}) => on[type]({ clientX: x, clientY: y, pointerType: 'touch', target: { closest: () => null }, ...more }), after = (ms) => { clock += ms; };
  const count = (steps) => { const from = picked; after(5000); steps(); return picked - from; };
  assert.equal(count(() => { send('pointerdown', 50, 50, { pointerType: 'mouse' }); after(3000); send('click'); }), 1, 'chuột, bấm chậm cũng được');
  assert.equal(count(() => { send('pointerdown'); after(80); send('click', 54, 53); }), 1, 'chạm hơi rung tay');
  assert.equal(count(() => { send('pointerdown'); after(80); send('click', 50, 66); }), 0, 'kéo đi một đoạn');
  assert.equal(count(() => { send('pointerdown'); after(900); send('click'); }), 0, 'giữ lâu');
  assert.equal(count(() => { page.scroll(); after(60); send('pointerdown'); after(60); send('click'); }), 0, 'chạm để dừng trang đang trôi');
  assert.equal(count(() => { page.scroll(); after(400); send('pointerdown'); after(60); send('click'); }), 1, 'trang đã đứng yên');
  assert.equal(count(() => { send('pointerdown'); after(30); page.scroll(); after(30); send('click'); }), 0, 'trang cuộn trong lúc chạm');
  assert.equal(count(() => { send('pointerdown'); send('pointercancel'); after(30); send('click'); }), 0, 'trình duyệt nhận là vuốt');
  assert.equal(count(() => { send('pointerdown'); after(60); send('click', 50, 50, { target: { closest: () => ({}) } }); }), 0, 'nút nằm trên hình');
  assert.equal(count(() => send('click')), 1, 'bấm bằng bàn phím hay phần mềm đọc màn hình');
});
test('sửa tên bài đang hát thì người ghi nhầm không bị tính một lượt', () => {
  const q = createQueue(), add = (by, by2) => q.add({ title: `Bài của ${by}`, by, by2 }); q.setFair(true);
  const wrong = add('Lan'); add('Hoa'); q.take(); q.sing(wrong.qid, 'Tú', 'Minh'); q.sing(wrong.qid, 'Minh', '');
  assert.deepEqual(['Lan', 'Tú', 'Minh'].map((x) => add(x).turn), [1, 1, 2]);
});
test('tên gợi ý: người hát gần đây nhất đứng cuối, kể cả khi đã hát từ lâu', () => {
  const lib = createLibrary({ file: path.join(folder(), 'thu-vien.json') }); for (const by of ['Lan', 'Hoa', 'Tú', 'Lan']) lib.addScore({ title: 'Bài', by, score: 80 }, 0);
  assert.deepEqual(lib.names(), ['Hoa', 'Tú', 'Lan']);
});
