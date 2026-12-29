const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createDownloader } = require('../lib/downloader');
const { SegmentedFile, CHUNK } = require('../lib/segmented');
const { parseIndex } = require('../lib/mp4');
const A = 'aaaaaaaaaaa', B = 'bbbbbbbbbbb', C = 'ccccccccccc';

// Công cụ giả: yt-dlp báo bị chặn trong n lần đầu, FFmpeg chỉ nối hai file.
function fakeTools({ blocked = 0 } = {}) {
  const t = { asks: 0, refreshes: 0, ensure: async () => {}, refresh: async () => { t.refreshes++; }, ffmpeg: () => null,
    runFfmpeg: async (args) => { fs.writeFileSync(args.at(-1), 'da ghep'); },
    ask: () => { if (++t.asks <= blocked) throw new Error("[youtube] x: Sign in to confirm you're not a bot"); } };
  return t;
}
function setup(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kara-')), cache = path.join(dir, 'video-tam');
  fs.mkdirSync(cache, { recursive: true });
  const t0 = 1_800_000_000_000, clock = { t: t0 };
  for (const id of [A, B]) fs.writeFileSync(path.join(cache, id + '.mp4'), 'x');
  fs.writeFileSync(path.join(cache, C + '.v.part'), 'dở dang');
  fs.writeFileSync(path.join(cache, 'danh-sach.json'), JSON.stringify({ [A]: { title: 'A', at: t0, bytes: 1 }, [B]: { title: 'B', at: t0 + 5000, bytes: 1 } }));
  const tools = extra.tools || fakeTools();
  const dl = createDownloader({ dir, tools, now: () => clock.t, retryWait: 5, linkPause: 1, ...extra });
  return { dir, cache, clock, t0, tools, dl, files: () => fs.readdirSync(cache).sort() };
}
const exists = (s, id) => fs.existsSync(path.join(s.cache, id + '.mp4'));

// MP4 phân đoạn tối giản: ftyp, moov, sidx rồi dữ liệu.
function sample(size) {
  const box = (type, body) => { const b = Buffer.alloc(8 + body.length); b.writeUInt32BE(b.length, 0); b.write(type, 4, 'latin1'); body.copy(b, 8); return b; };
  const body = Buffer.alloc(24 + 2 * 12), head = box('ftyp', Buffer.alloc(16)), moov = box('moov', Buffer.alloc(100));
  const data = size - head.length - moov.length - body.length - 8, half = Math.floor(data / 2);
  body.writeUInt32BE(1000, 8); body.writeUInt16BE(2, 22);
  [half, data - half].forEach((n, i) => { body.writeUInt32BE(n, 24 + i * 12); body.writeUInt32BE(5000, 28 + i * 12); });
  const out = Buffer.alloc(size); Buffer.concat([head, moov, box('sidx', body)]).copy(out);
  for (let i = size - data; i < size; i++) out[i] = i % 251;
  return out;
}
// Máy chủ mẫu có Range. early: n lượt đầu trả 403 như link vừa cấp. expire: sau n lượt thì link cũ trả 403.
async function host(files, { early = 0, expire = Infinity } = {}) {
  let hits = 0;
  const ranges = [];
  const server = http.createServer((q, r) => {
    const f = files[q.url.split('?')[0]], [, a, b] = /bytes=(\d+)-(\d+)/.exec(q.headers.range);
    if (++hits <= early || (hits > expire && !q.url.includes('moi'))) return r.writeHead(403).end();
    ranges.push(+a);
    r.writeHead(206).end(f.subarray(+a, +b + 1));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  server.unref();
  return { base: `http://127.0.0.1:${server.address().port}`, ranges, close: () => server.close() };
}
const info = (base, v, a, q = '') => ({ title: 'Bài mẫu', duration: 10, requested_formats: [
  { url: `${base}/v${q}`, protocol: 'https', ext: 'mp4', filesize: v.length, http_headers: {}, vcodec: 'avc1.64002A' },
  { url: `${base}/a${q}`, protocol: 'https', ext: 'm4a', filesize: a.length, http_headers: {}, acodec: 'mp4a.40.2' }] });

test('dọn file dở dang, quên video đã bị xóa bằng tay', () => {
  const s = setup();
  fs.rmSync(path.join(s.cache, B + '.mp4'));
  s.dl.sweep();
  assert.deepStrictEqual(s.files(), [A + '.mp4', 'danh-sach.json', 'danh-sach.json.cu']);
  assert.deepStrictEqual(s.dl.list().map((v) => v.id), [A]);
});
test('xóa video theo yêu cầu, từ chối mã video lạ', async () => {
  const s = setup();
  assert.deepStrictEqual(s.dl.remove([A, C, 'la']), [A]);
  assert.ok(!exists(s, A) && exists(s, B));
  assert.strictEqual(s.dl.cached(A), null);
  await assert.rejects(s.dl.get('../../etc/pwd'), /không hợp lệ/);
});
test('nhớ tên kênh, lần hát gần nhất và link trang khác sau khi mở lại', async () => {
  const v = sample(CHUNK), a = sample(CHUNK / 2), h = await host({ '/v': v, '/a': a }), s = setup({ resolve: async () => info(h.base, v, a) });
  s.dl.know({ id: C, channel: 'Kênh mẫu' });
  await s.dl.get(C);
  s.clock.t += 5000; s.dl.touch(C);
  const W = 'wbbbbbbbbbb', file = path.join(s.cache, 'danh-sach.json'), all = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...all, [W]: { title: 'W', at: s.t0, bytes: 1, url: 'https://vidu.vn/a' } }));
  const again = createDownloader({ dir: s.dir, tools: s.tools }), c = again.list().find((x) => x.id === C);
  assert.deepStrictEqual([c.channel, c.at, c.sung], ['Kênh mẫu', s.t0, s.t0 + 5000]);
  assert.strictEqual(again.page(W), 'https://vidu.vn/a');
  h.close();
});
test('đọc được mục lục của file phân đoạn', () => {
  const p = parseIndex(sample(500_000));
  assert.deepStrictEqual(p.init, [0, 131]);
  assert.strictEqual(p.segments.length, 2);
  assert.strictEqual(p.segments[1].to, 499_999);
  assert.deepStrictEqual([p.segments[1].start, p.segments[1].end], [5, 10]);
  assert.strictEqual(parseIndex(Buffer.from('không phải mp4 đâu nhé')), null);
});
test('mở được bài khi chưa tải xong, tải xong thì ghép và dọn file tạm', async () => {
  const v = sample(6 * CHUNK + 77), a = sample(CHUNK / 2), h = await host({ '/v': v, '/a': a });
  const tools = fakeTools({ blocked: 2 });
  const s = setup({ tools, resolve: async () => { tools.ask(); return info(h.base, v, a); } });
  const r = await s.dl.open(C);
  assert.strictEqual(tools.asks, 3, 'bị chặn hai lần đầu thì lần ba vẫn mở được');
  assert.strictEqual(r.tracks.v.mime, 'video/mp4; codecs="avc1.64002A"');
  const parts = [];
  for await (const b of r.tracks.v.source.read(5 * CHUNK - 10, 6 * CHUNK + 76)) parts.push(b);
  assert.ok(Buffer.concat(parts).equals(v.subarray(5 * CHUNK - 10)), 'dữ liệu đọc ra phải đúng từng byte');
  assert.strictEqual((await s.dl.get(C)).title, 'Bài mẫu');
  assert.ok(s.files().includes(C + '.v.part'), 'bài đang phát còn cần file tải dần');
  s.dl.release(C);
  assert.deepStrictEqual(s.files().filter((f) => f.startsWith(C)), [C + '.mp4']);
  h.close();
});
test('đang tải sẵn dở mà được chọn hát thì không mất file giữa chừng', async () => {
  const v = sample(12 * CHUNK), a = sample(CHUNK / 2), h = await host({ '/v': v, '/a': a });
  const s = setup({ resolve: async () => info(h.base, v, a) });
  const ahead = s.dl.get(C);
  while (!s.dl.progress(C)) await new Promise((r) => setTimeout(r, 1));
  s.dl.sweep(null); // bài trước vừa kết thúc
  const r = await s.dl.open(C);
  await ahead;
  assert.ok(r.tracks && s.files().includes(C + '.v.part'));
  s.dl.sweep(null);
  assert.deepStrictEqual(s.files().filter((f) => f.startsWith(C)), [C + '.mp4']);
  h.close();
});
test('bị chặn mãi thì dừng sau ba lần và báo bằng tiếng Việt', async () => {
  const tools = fakeTools({ blocked: 99 }), s = setup({ tools, resolve: async () => tools.ask() });
  await assert.rejects(s.dl.open(C), /YouTube đang tạm chặn/);
  assert.strictEqual(tools.asks, 3);
  assert.strictEqual(s.dl.progress(C), null);
});
test('link hết hạn giữa chừng thì xin link mới và tải tiếp', async () => {
  const v = sample(5 * CHUNK), a = sample(CHUNK / 2), h = await host({ '/v': v, '/a': a }, { expire: 3 });
  let n = 0;
  const s = setup({ resolve: async () => info(h.base, v, a, n++ ? '?moi' : '') });
  await s.dl.get(C);
  assert.strictEqual(n, 2);
  assert.ok(s.dl.cached(C));
  h.close();
});
test('link mới cũng hỏng thì xin thêm một lần nữa rồi mới thôi', async () => {
  const v = sample(CHUNK), a = sample(CHUNK / 2);
  for (const good of [2, 9]) {
    const h = await host({ '/v': v, '/a': a }, { expire: 0 });
    let n = 0;
    const s = setup({ resolve: async () => info(h.base, v, a, n++ >= good ? '?moi' : '') });
    if (good === 2) assert.ok((await s.dl.get(C)).file); else await assert.rejects(s.dl.get(C), /mã 403/);
    assert.strictEqual(n, 3);
    h.close();
  }
});
test('link vừa cấp bị từ chối lúc đầu thì chờ rồi dùng lại link đó', async () => {
  const v = sample(2 * CHUNK), a = sample(CHUNK / 2), h = await host({ '/v': v, '/a': a }, { early: 6 });
  let n = 0;
  const s = setup({ resolve: async () => { n++; return info(h.base, v, a); } });
  assert.ok((await s.dl.open(C)).tracks);
  assert.strictEqual(n, 1);
  assert.ok((await s.dl.get(C)).file);
  h.close();
});
test('hỏi nhanh trước, không được thì hỏi như mặc định', async () => {
  const v = sample(CHUNK), a = sample(CHUNK / 2), h = await host({ '/v': v, '/a': a });
  for (const [fail, times] of [[false, 1], [true, 2]]) {
    const asked = [], tools = { ...fakeTools(), yt: async (args) => {
      asked.push(args[args.indexOf('--extractor-args') + 1]);
      if (fail && asked.length === 1) throw new Error('Requested format is not available');
      return JSON.stringify(info(h.base, v, a));
    } };
    assert.ok((await setup({ tools }).dl.get(C)).file);
    assert.strictEqual(asked.length, times);
    assert.ok(asked[0].includes('visionos') && (!fail || !asked[1].includes('player_client')));
  }
  h.close();
});
test('hủy tải thì không để lại file', async () => {
  const v = sample(40 * CHUNK), a = sample(CHUNK / 2), h = await host({ '/v': v, '/a': a });
  const s = setup({ resolve: async () => info(h.base, v, a) });
  const done = s.dl.get(C);
  await s.dl.open(C);
  s.dl.cancel(C);
  await assert.rejects(done);
  s.dl.release(C);
  assert.deepStrictEqual(s.files().filter((f) => f.startsWith(C)), []);
  h.close();
});
test('tua tới đâu thì tải chỗ đó trước', async () => {
  const v = sample(30 * CHUNK), h = await host({ '/v': v });
  const f = new SegmentedFile({ url: h.base + '/v', size: v.length, file: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kara-')), 'v') });
  for await (const b of f.read(25 * CHUNK, 25 * CHUNK + 9)) assert.ok(b.equals(v.subarray(25 * CHUNK, 25 * CHUNK + 10)));
  assert.ok(h.ranges.length < 10 && h.ranges.includes(25 * CHUNK));
  await f.done;
  assert.ok(fs.readFileSync(f.file).equals(v));
  h.close();
});
