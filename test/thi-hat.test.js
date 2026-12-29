const test = require('node:test');
const assert = require('node:assert');
const { createDuel, split, byLines } = require('../lib/duel');

test('mỗi bên một bài: lần lượt, phiếu cộng điểm, bên không có điểm hát lại', () => {
  const d = createDuel();
  d.start({ names: ['Lan', 'Minh'], kind: 'bai', rounds: 2 });
  assert.equal(d.side(), 0);
  d.begin(); d.leave(); // bài không có điểm
  assert.equal(d.side(), 0);
  for (const p of [80, 90, 84]) { d.begin(); d.add([p]); }
  assert.equal(d.side(), 1);
  assert.equal(d.done(), false);
  d.vote('a', 0); d.vote('b', 0); d.vote('b', 1); d.vote('c', 1);
  assert.deepEqual(d.view().votes, [1, 2]);
  d.begin(); d.add([70]);
  assert.equal(d.done(), true);
  assert.deepEqual(d.finish(), { names: ['Lan', 'Minh'], points: [82, 80], votes: [1, 2], bonus: [0, 3], total: [82, 83], winner: 1 });
  assert.equal(d.on(), false);
  assert.throws(() => d.vote('a', 0));
  assert.throws(() => d.start({ names: ['Lan', 'Lan'] }));
});

test('chung một bài: số đoạn chẵn, đổi lượt ở chỗ nghỉ giữa hai câu', () => {
  const plain = split(240);
  assert.equal(plain.length % 2, 0);
  assert.deepEqual(plain.map(([, s]) => s), plain.map((_, i) => i % 2));
  // Câu dài 8 giây, nghỉ 2 giây
  const notes = []; for (let line = 0; line < 20; line++) for (let k = 0; k < 16; k++) notes.push([15 + line * 10 + k * 0.5, 0.45, 60 + (k % 5)]);
  const plan = split(240, notes);
  assert.equal(plan.length % 2, 0);
  for (const [t] of plan.slice(1)) assert.ok(!notes.some(([a, long]) => t > a && t < a + long), `đổi lượt giữa câu ở ${t}`);
  for (const [t] of plan.slice(1)) assert.ok((t - 15) % 10 >= 7.9, `không đúng chỗ nghỉ: ${t}`);
  const d = createDuel(); d.start({ kind: 'chung' }); d.begin(); d.plan(0, []); assert.equal(d.view().plan, null); d.plan(240, notes); assert.equal(d.view().plan.length, plan.length);
  d.add([88, 0]); assert.equal(d.done(), true);
});

test('chung một bài: chia theo lời nam, lời nữ, đổi bên được', () => {
  const lines = [0, 0, 1, 2, 1, 0].map((who, i) => ({ from: 10 + i * 5, to: 14 + i * 5, who }));
  const plan = byLines(lines); assert.deepEqual(plan.map(([, who]) => who), [0, 1, 2, 1, 0]); assert.deepEqual(plan.map(([t]) => t), [0, 19.5, 24.5, 29.5, 34.5]);
  // Bài một giọng: thay nhau, mỗi lượt ít nhất 8 giây.
  assert.deepEqual(byLines(lines.map(({ from, to }) => ({ from, to })), true).map(([, who]) => who), [0, 1, 0]);
  const d = createDuel(); d.start({ kind: 'chung', names: ['An', 'Bình'] }); d.begin(); d.plan(200, []);
  assert.equal(d.view().how, 'doan');
  d.lines({ found: false, how: 'cau', lines: [] }); assert.equal(d.view().how, 'doan');
  d.lines({ found: true, how: 'mau', lines }); assert.equal(d.view().how, 'mau'); d.plan(200, []);
  d.swap(); assert.deepEqual(d.view().plan.map(([, who]) => who), [1, 0, 2, 0, 1]);
});
