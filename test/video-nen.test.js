const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createBackdrop, cutAt } = require('../lib/backdrop');
const A = 'aaaaaaaaaaa', B = 'bbbbbbbbbbb';
const box = (type, body) => { const b = Buffer.alloc(8 + body.length); b.writeUInt32BE(b.length, 0); b.write(type, 4, 'latin1'); body.copy(b, 8); return b; };
// Video 40 đoạn, mỗi đoạn 30 giây và 100 KB: dài 20 phút.
function sample(count = 40, bytes = 100_000) {
  const body = Buffer.alloc(24 + count * 12); body.writeUInt32BE(1000, 8); body.writeUInt16BE(count, 22);
  for (let i = 0; i < count; i++) { body.writeUInt32BE(bytes, 24 + i * 12); body.writeUInt32BE(30_000, 28 + i * 12); }
  const head = Buffer.concat([box('ftyp', Buffer.alloc(16)), box('moov', Buffer.alloc(100)), box('sidx', body)]);
  return { file: Buffer.concat([head, Buffer.alloc(count * bytes, 7)]), head: head.length };
}
function setup(t, extra = {}) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kara-nen-')), 'video-nen'), video = sample(), seen = [], asked = [];
  const wall = createBackdrop({
    dir, pause: 1, retryWait: 20, yieldWait: 5,
    tools: { ensure: async () => {}, runFfmpeg: async (args) => { seen.cut = fs.statSync(args[1]).size; fs.writeFileSync(args.at(-1), 'nen'); } },
    resolve: () => ({ url: 'http://x/v', filesize: video.file.length }),
    fetch: async (_url, o) => { const [, from, to] = /bytes=(\d+)-(\d+)/.exec(o.headers.Range).map(Number); asked.push(to); return new Response(video.file.subarray(from, to + 1), { status: 206 }); },
    onChange: (id, file) => seen.push([id, file]), ...extra,
  });
  t.after(() => wall.stop());
  const until = async (fn) => { for (let i = 0; i < 400 && !fn(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(fn()); };
  return { dir, video, seen, asked, wall, until, files: () => fs.readdirSync(dir) };
}

test('chỉ tải mười phút đầu của video nền rồi báo có file', async (t) => {
  const s = setup(t);
  s.wall.want(A); assert.equal(s.wall.file(), null);
  await s.until(() => s.seen.length);
  assert.deepEqual(s.seen[0], [A, path.join(s.dir, `${A}.mp4`)]);
  assert.equal(s.seen.cut, s.video.head + 20 * 100_000); // 20 đoạn 30 giây
  assert.ok(Math.max(...s.asked) < s.video.head + 20 * 100_000 + 1);
  assert.deepEqual(s.files(), [`${A}.mp4`]);
});

test('đổi video nền thì xóa đoạn cũ, bỏ video nền thì xóa hết', async (t) => {
  const s = setup(t);
  s.wall.want(A); await s.until(() => s.seen.length === 1);
  s.wall.want(B); await s.until(() => s.seen.length === 2);
  assert.deepEqual(s.files(), [`${B}.mp4`]);
  s.wall.want(''); assert.deepEqual(s.files(), []);
});

test('đổi video khi đang tải thì chỉ báo video mới', async (t) => {
  const s = setup(t);
  s.wall.want(A); s.wall.want(B); await s.until(() => s.seen.length);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(s.seen.map((x) => x[0]), [B]);
  assert.deepEqual(s.files(), [`${B}.mp4`]);
});

test('đổi video đúng lúc đang ghép file, rồi đổi lại ngay: không lẫn, không sót file', async (t) => {
  let hold = null; const s = setup(t, {});
  const slow = createBackdrop({ dir: s.dir, pause: 1, tools: { ensure: async () => {}, runFfmpeg: async (args) => { if (!hold) await new Promise((ok) => { hold = ok; }); fs.writeFileSync(args.at(-1), 'nen'); } }, resolve: () => ({ url: 'http://x/v', filesize: s.video.file.length }), fetch: async (_u, o) => { const [, from, to] = /bytes=(\d+)-(\d+)/.exec(o.headers.Range).map(Number); return new Response(s.video.file.subarray(from, to + 1), { status: 206 }); }, onChange: (id, file) => s.seen.push([id, file]) });
  slow.want(A); await s.until(() => hold); slow.want(B); slow.want(A); await s.until(() => s.seen.length); hold();
  await s.until(() => s.files().length === 1);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(s.seen.map((x) => x[0]), [A]); assert.deepEqual(s.files(), [`${A}.mp4`]); slow.stop();
});

test('không tải được thì báo để phát thẳng từ YouTube, lát sau thử lại', async (t) => {
  let n = 0; const file = sample().file.length;
  const s = setup(t, { resolve: () => { if (++n < 3) throw new Error('bị chặn'); return { url: 'http://x/v', filesize: file }; } });
  s.wall.want(A); await s.until(() => s.seen.length === 2);
  assert.equal(s.seen[0][1], false); assert.ok(s.seen[1][1].endsWith(`${A}.mp4`));
});

test('đang tải bài hát thì video nền nhường đường truyền', async (t) => {
  let busy = true;
  const s = setup(t, { busy: () => busy });
  s.wall.want(A); await new Promise((r) => setTimeout(r, 60));
  assert.equal(s.asked.length, 0);
  busy = false; await s.until(() => s.seen.length);
  assert.ok(s.seen[0][1]);
});

test('video nền nặng thì dừng ở mức dung lượng cho phép', () => {
  const segments = Array.from({ length: 10 }, (_, i) => ({ from: i * 100, to: i * 100 + 99, start: i * 5, end: i * 5 + 5 }));
  assert.equal(cutAt(segments, 1000, { length: 600, most: 350 }), 300);
  assert.equal(cutAt(segments, 1000, { length: 12, most: 9999 }), 300);
  assert.equal(cutAt(segments, 1000), 1000);
  assert.equal(cutAt(segments, 1000, { length: 600, most: 10 }), 100);
});
