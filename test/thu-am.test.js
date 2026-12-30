const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { createRecordings } = require('../lib/record');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (ok) => { for (let i = 0; i < 500 && !ok(); i++) await wait(10); }; // ổ đĩa chậm thì chờ tới khi ghi xong

test('cất bản thu, đo mức giọng, bỏ bản quá ngắn, xóa sau 24 giờ', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thu-')); let clock = Date.now(), args = null;
  const r = createRecordings({ dir, folder: path.join(dir, 'nhac'), now: () => clock, tools: { runFfmpeg: async (a) => { args = a; fs.writeFileSync(a.at(-1), 'x'); } } });
  const second = new Int16Array(3 * 8000); for (let i = 0; i < 8000; i++) { second[3 * i] = i % 2 ? 1000 : -1000; second[3 * i + 1] = second[3 * i + 2] = i % 2 ? 8000 : -8000; }
  const id = r.begin({ title: 'Diễm: Xưa?', by: 'Lan', rate: 8000 });
  for (let s = 0; s < 20; s++) r.chunk(id, second.buffer);
  r.chunk('khac', second.buffer); r.score(91); r.end(id);
  await until(() => r.list().length);
  const [one] = r.list();
  assert.equal(one.seconds, 20); assert.equal(one.score, 91); r.score(95, id); assert.equal(r.list()[0].score, 95);
  assert.ok(Math.abs(r.open(id).gain - 10) < 0.2, 'giọng nhỏ hơn nhạc 8 lần thì được nâng lên');
  const short = r.begin({ title: 'Ngắn', rate: 8000 }); r.chunk(short, second.buffer); r.end(short); await until(() => !fs.existsSync(path.join(dir, 'ban-thu-tam', `${short}.pcm`)));
  assert.equal(r.list().length, 1);
  const { name, code } = await r.mix(id, { voice: 1, music: 0.8, lag: 0.12 });
  assert.match(name, /^Diễm Xưa - Lan \d{4}-\d\d-\d\d \d\dh\d\d\.m4a$/);
  assert.match(args[args.indexOf('-filter_complex') + 1], /atrim=start=0\.120/);
  assert.equal(r.shared(code), path.join(dir, 'nhac', name)); assert.equal(r.shared('sai'), null);
  assert.equal(r.list()[0].saved, name);
  clock += 25 * 3600e3; r.sweep();
  assert.equal(r.list().length, 0); assert.deepEqual(fs.readdirSync(path.join(dir, 'ban-thu-tam')), ['danh-sach.json', 'danh-sach.json.cu']);
  assert.ok(fs.existsSync(path.join(dir, 'nhac', name)), 'file đã lưu thì giữ');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('đổi tên người hát ở bản thu: lúc đang thu, và sau khi đã lưu thành file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thu-')), r = createRecordings({ dir, folder: path.join(dir, 'nhac'), tools: { runFfmpeg: async (a) => fs.writeFileSync(a.at(-1), 'x') } }), second = new Int16Array(3 * 8000).fill(900);
  const id = r.begin({ title: 'Hạ Trắng', by: '', rate: 8000 }); for (let s = 0; s < 20; s++) r.chunk(id, second.buffer);
  r.name(id, ' Lan  Anh '); r.end(id); r.name(id, 'Lan'); await until(() => r.list().length); assert.equal(r.list()[0].by, 'Lan');
  const a = await r.mix(id); assert.match(a.name, /^Hạ Trắng - Lan /); r.name(id, 'Lan'); assert.equal(r.list()[0].renamed, false, 'tên không đổi thì thôi');
  r.name(id, 'Minh'); assert.deepEqual([r.list()[0].by, r.list()[0].renamed, r.list()[0].saved], ['Minh', true, '']);
  const b = await r.mix(id); assert.match(b.name, /^Hạ Trắng - Minh /); assert.deepEqual(fs.readdirSync(path.join(dir, 'nhac')), [b.name], 'file mang tên cũ được thay'); assert.equal(r.list()[0].saved, b.name);
  r.name('khong-co', 'X'); fs.rmSync(dir, { recursive: true, force: true });
});
