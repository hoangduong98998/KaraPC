import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createEnding } from '../lib/ending.mjs';
const require = createRequire(import.meta.url), { createSearch } = require('../lib/search'), { choose, createHearing } = require('../lib/hear');
const id = (n) => 'V' + String(n).padStart(10, '0');

test('chuyển trang tìm kiếm: lấy tiếp, bỏ bài trùng, biết khi nào hết', async () => {
  const asked = [], total = 60;
  const tools = { ensure: async () => {}, yt: async (args) => { const from = args.includes('--playlist-start') ? +args[args.indexOf('--playlist-start') + 1] - 1 : 0, to = Math.min(total, +/ytsearch(\d+):/.exec(args.at(-1))[1]); asked.push([from, to]); return JSON.stringify({ entries: Array.from({ length: Math.max(0, to - from) }, (_, i) => ({ id: id(from && i < 3 ? i : from + i), title: 'Bài ' + (from + i), duration: 200 })) }); } };
  const search = createSearch({ tools }), a = await search.page('diễm xưa'), b = await search.page('diễm xưa', 'karaoke', 1), c = await search.page('diễm xưa', 'karaoke', 2);
  assert.deepEqual([a.songs.length, a.more, a.page], [24, true, 0]); assert.deepEqual([b.songs.length, b.more, b.page], [21, true, 1]); assert.deepEqual([c.songs.length, c.more, c.page], [9, false, 2]);
  assert.deepEqual(asked, [[0, 24], [24, 48], [48, 72 > total ? 60 : 72]]);
  assert.equal(new Set([...a.songs, ...b.songs, ...c.songs].map((s) => s.id)).size, 54);
  assert.equal((await search.page('diễm xưa', 'karaoke', 7)).page, 2); assert.equal((await search('diễm xưa')).length, 24); assert.equal(asked.length, 3, 'kết quả cũ được nhớ lại');
  assert.deepEqual(await search.page('  '), { songs: [], more: false, page: 0 });
});
test('giọng nói: chọn thứ tiếng nghe chắc hơn, bản kia làm lựa chọn thứ hai', () => {
  const vi = (text, sure) => ({ lang: 'vi', text, sure }), en = (text, sure) => ({ lang: 'en', text, sure });
  assert.deepEqual(choose([vi('diễm xưa', 0.9), en('jim sue', 0.5)], 1.2), { text: 'diễm xưa', other: '' });
  assert.deepEqual(choose([vi('hét lâu', 0.62), en('hello adele', 0.93)], 1.4), { text: 'hello adele', other: 'hét lâu' });
  assert.deepEqual(choose([vi('di tình hoàng thủy linh', 0.62), en('sitting one dwelling', 0.93)], 2), { text: 'sitting one dwelling', other: 'di tình hoàng thủy linh', clear: true });
  for (const x of ['nghiêng nghiêng quyển giấy', 'khuya xuống phố', 'ước gì đường về', 'nguyễn huệ oai hùng']) assert.equal(choose([vi(x, 0.7), en('something', 0.95)], 1).clear, true, x);
  for (const x of ['mi hart worn', 'yesy wan ser copnter', 'op mich lason', 'sep oe']) assert.equal(choose([vi(x, 0.7), en('something', 0.95)], 1).clear, undefined, x);
  assert.deepEqual(choose([vi('', 0), en('', 0)], 1), { text: '', other: '' }); assert.deepEqual(choose([vi('ờ', 0.2), en('', 0)], 1), { text: '', other: '' });
});
test('nói xong thì tự dừng, phòng ồn đều không bị tính là tiếng nói', () => {
  const run = (level) => { const push = createEnding(); for (let t = 0; t < 20; t += 0.05) if (push(level(t), 0.05)) return t; return null; };
  const said = run((t) => (t > 1 && t < 2.5 ? 0.1 : 0.002)); assert.ok(said > 3.4 && said < 3.9, String(said));
  const pause = run((t) => ((t > 0.5 && t < 1.2) || (t > 1.8 && t < 2.4) ? 0.1 : 0.002)); assert.ok(pause > 3.3 && pause < 3.8, String(pause));
  const nothing = run(() => 0.004); assert.ok(nothing > 5.8 && nothing < 6.3, String(nothing));
  const music = run((t) => 0.05 + 0.05 * Math.abs(Math.sin(t * 3))); assert.ok(music > 5.8 && music < 6.3, String(music));
  const long = run((t) => (t > 0.5 && t % 1 < 0.6 ? 0.1 : 0.002)); assert.ok(long > 9.8 && long <= 10.1, String(long));
});
test('bộ nhận giọng nói: tải một lần, tắt đột ngột thì báo lỗi và lần sau mở lại được', async () => {
  const { EventEmitter } = await import('node:events'), fs = require('fs'), path = require('path'), os = require('os'), { MODELS } = require('../lib/hear'), { PACKS } = require('../lib/split'); let opened = 0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kara-nghe-')), got = [], shown = [], tools = { tools: dir, fetchTo: async (url, to, { onPart } = {}) => { got.push(url); onPart?.(1000); fs.writeFileSync(to, 'x'); }, untar: async () => {} };
  const worker = () => { const w = new EventEmitter(), n = ++opened; w.connected = true; w.kill = () => {}; w.send = ({ id, pcm }) => setImmediate(() => { if (n === 1 && pcm) { w.connected = false; w.emit('exit', 1); } else w.emit('message', { id, ...(pcm && { seconds: 1, heard: [{ lang: 'vi', text: 'hạ trắng', sure: 0.9 }] }) }); }); return w; };
  const h = createHearing({ tools, worker, onChange: (p) => shown.push(p) }); assert.equal(h.ready(), false);
  await h.warm(); assert.equal(h.ready(), true); assert.equal(got.length, PACKS.length + Object.values(MODELS).flatMap((m) => Object.values(m.files)).length); assert.deepEqual(shown[0], { percent: 0, mb: 220 }); assert.equal(shown.at(-2).percent, 100); assert.equal(shown.at(-1), null);
  await assert.rejects(h.hear(new Int16Array(16000)), /dừng đột ngột/); assert.equal((await h.hear(new Int16Array(16000))).text, 'hạ trắng'); assert.equal(opened, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});
