// Thứ tự làm việc của bộ tách giọng, dùng một tiến trình giả trả lời theo ý bài kiểm tra.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { createSplitter } = require('../lib/split');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function setup({ slow = 40 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tach-')), order = [], pace = [];
  const tools = { tools: dir, ensure: async () => {}, ffmpeg: () => 'ffmpeg', fetchTo: async (_u, to) => fs.writeFileSync(to, ''), untar: async () => {}, runFfmpeg: async (args) => { await wait(slow); fs.writeFileSync(args.at(-1), 'nén'); }, pcm: async () => new Float32Array(8), yt: async () => {} };
  // Mỗi việc báo có đoạn đầu ở nửa chừng rồi xong. Bị bảo dừng thì vẫn kịp báo thêm một đoạn rồi mới dừng.
  const worker = () => {
    const c = new EventEmitter(); let timers = [];
    Object.assign(c, { connected: true, kill() { timers.forEach(clearTimeout); c.connected = false; c.emit('exit'); }, send(m) {
      if (m.halt) { timers.forEach(clearTimeout); setTimeout(() => { if (m.late !== false) c.emit('message', { ready: [0, 10], total: 100 }); c.emit('message', { halted: true }); }, 3); return; }
      if (m.slow !== undefined) pace.push([m.file || 'đang làm', !!m.slow]);
      if (!m.file) return;
      order.push(m.file);
      for (const f of [m.music, m.voice, m.notes]) if (f) fs.writeFileSync(f, f === m.notes ? '[]' : 'wav');
      timers = [setTimeout(() => c.emit('message', { ready: [0, 50], total: 100 }), slow / 2), setTimeout(() => c.emit('message', { done: true, seconds: 1 }), slow)];
    } });
    return c;
  };
  return { dir, order, pace, tools, splitter: createSplitter({ dir, tools, worker }) };
}
test('bài đang hát chen ngang được cả việc ưu tiên của bài trước', async () => {
  const s = setup(), k = s.splitter.notes('K', 'k', { first: true });
  await wait(15);
  await s.splitter.get('S', 's', { first: true });
  await k;
  assert.deepStrictEqual(s.order, ['k', 's', 'k']);
});
test('bài bị ngắt rồi tới lượt hát thì không nhận file đã bỏ', async () => {
  const s = setup(), b = s.splitter.get('B', 'b');
  await wait(10);
  s.splitter.get('A', 'a', { first: true }).catch(() => {});
  s.splitter.cancel('A'); // qua bài B ngay
  const grows = [];
  const done = s.splitter.get('B', 'b', { first: true, onStart: (g) => grows.push(g) });
  await b; await done;
  assert.strictEqual(grows.length, 1);
  assert.ok(!grows[0].music.stopped);
});
test('việc lấy nốt đang nằm chờ được đưa lên khi tới lượt hát bài đó', async () => {
  const s = setup(), x = s.splitter.get('X', 'x'), y = s.splitter.get('Y', 'y'), n = s.splitter.notes('K', 'k');
  await wait(10);
  s.splitter.hurry('not-K'); s.splitter.hurry('không có');
  await Promise.all([x, y, n]);
  assert.deepStrictEqual(s.order, ['x', 'k', 'y', 'x']);
});
test('đang nén thì chưa cho xóa, nén xong mới xóa sạch', async () => {
  const s = setup();
  await s.splitter.get('A', 'a');
  await wait(10); // đang nén file đầu
  assert.strictEqual(s.splitter.remove('A'), false);
  assert.ok(s.splitter.cached('A'));
  await wait(150);
  assert.strictEqual(s.splitter.remove('A'), true);
  assert.deepStrictEqual(fs.readdirSync(path.join(s.dir, 'tach-giong')), []);
});
test('bài đã rời màn hình mà còn lượt trong hàng chờ thì không ngắt việc của bài đang hát', async () => {
  const s = setup();
  s.splitter.lead('K'); s.splitter.lead('S'); // K vừa bị bỏ qua, S đang hát
  const grows = [], a = s.splitter.get('S', 's', { first: true, onStart: (g) => grows.push(g) });
  await wait(25);
  const k = s.splitter.notes('K', 'k', { first: true });
  await a; await k;
  assert.deepStrictEqual(s.order, ['s', 'k']);
  assert.ok(!grows[0].music.stopped);
});
test('bài tách từ bản cũ: tắt giữa lúc tách lại thì không coi file dở là đã xong', async () => {
  const s = setup(), dir = path.join(s.dir, 'tach-giong'), again = () => createSplitter({ dir: s.dir, tools: s.tools, worker: () => { throw new Error('không cần'); } });
  for (const [end, text] of [['nhac.mp4', 'cũ'], ['giong.m4a', 'cũ'], ['not.json', '[]']]) fs.writeFileSync(path.join(dir, `A.${end}`), text);
  assert.strictEqual(s.splitter.cached('A'), null);
  const done = s.splitter.get('A', 'a');
  await wait(20); // file mới đang ghi dở
  assert.ok(fs.existsSync(path.join(dir, 'A.nhac.wav')));
  assert.strictEqual(s.splitter.cached('A'), null);
  assert.strictEqual(again().cached('A'), null, 'mở lại phần mềm lúc này');
  assert.ok(!fs.existsSync(path.join(dir, 'A.nhac.wav')), 'file dở được dọn');
  await done.catch(() => {});
});
test('máy đuối sức: việc làm sẵn thì chậm lại, người hát đang chờ thì vẫn làm nhanh', async () => {
  const s = setup(); s.splitter.slow(true);
  const next = s.splitter.get('B', 'b'); await wait(10); assert.deepStrictEqual(s.pace, [['b', true]]);
  s.splitter.get('B', 'b', { first: true }); assert.deepStrictEqual(s.pace.at(-1), ['đang làm', false]); await next; // bài đó tới lượt hát
  await s.splitter.get('A', 'a', { first: true }); assert.deepStrictEqual(s.pace.at(-1), ['a', false]);
  await s.splitter.notes('A', 'n', { first: true }); assert.deepStrictEqual(s.pace.at(-1), ['n', true]);
});
