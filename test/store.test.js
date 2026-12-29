const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openStore } = require('../lib/store');
const fresh = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'file-')), 'a.json');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('ghi rồi đọc lại, có giữ bản liền trước', () => {
  const file = fresh(), s = openStore(file);
  assert.deepStrictEqual([s.value, s.sure], [null, true], 'lần chạy đầu');
  s.save({ n: 1 }); s.save({ n: 2 });
  assert.deepStrictEqual([openStore(file).value, openStore(file).sure], [{ n: 2 }, true]);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file + '.cu', 'utf8')), { n: 1 });
  assert.ok(!fs.existsSync(file + '.moi'));
});
test('file chính hỏng hoặc mất thì dùng bản liền trước và báo là không chắc', () => {
  const file = fresh(), s = openStore(file);
  s.save({ n: 1 }); s.save({ n: 2 });
  for (const spoil of [() => fs.writeFileSync(file, ''), () => fs.writeFileSync(file, '[]'), () => fs.rmSync(file)]) {
    spoil();
    const x = openStore(file);
    assert.deepStrictEqual([x.value, x.sure], [{ n: 1 }, false]);
  }
  fs.writeFileSync(file, 'hỏng');
  const x = openStore(file);
  x.save({ n: 3 });
  assert.strictEqual(fs.readFileSync(file + '.hong', 'utf8'), 'hỏng');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file + '.cu', 'utf8')), { n: 1 }, 'file hỏng không được đè lên bản dự phòng');
  assert.deepStrictEqual([openStore(file).value, openStore(file).sure], [{ n: 3 }, true]);
});
test('cả hai file đều hỏng thì báo không chắc, không coi như lần chạy đầu', () => {
  const file = fresh();
  fs.writeFileSync(file, '{'); fs.writeFileSync(file + '.cu', '{');
  const x = openStore(file);
  assert.deepStrictEqual([x.value, x.sure], [null, false]);
});
test('chưa ghi được thì tự ghi lại bản mới nhất', async () => {
  const file = fresh(), s = openStore(file, { retry: 10 });
  s.save({ n: 1 });
  const real = fs.renameSync; let fails = 2;
  fs.renameSync = (...a) => { if (fails-- > 0) throw Object.assign(new Error('đang bị giữ'), { code: 'EPERM' }); return real(...a); };
  try { s.save({ n: 2 }); s.save({ n: 3 }); await wait(60); } finally { fs.renameSync = real; }
  assert.deepStrictEqual(openStore(file).value, { n: 3 });
});
test('file tốt mà đang bị giữ thì phải cất được nó đi rồi mới ghi đè', async () => {
  const file = fresh(); openStore(file).save({ n: 'tốt' });
  const read = fs.readFileSync, copy = fs.copyFileSync; let busy = true;
  const deny = (real) => (f, ...a) => { if (busy && f === file) throw Object.assign(new Error('đang bị giữ'), { code: 'EBUSY' }); return real(f, ...a); };
  fs.readFileSync = deny(read); fs.copyFileSync = deny(copy);
  try {
    const x = openStore(file, { retry: 10, patience: 0 });
    assert.deepStrictEqual([x.value, x.sure], [null, false]);
    x.save({ n: 'mới' }); await wait(30);
    busy = false; assert.deepStrictEqual(JSON.parse(read(file, 'utf8')), { n: 'tốt' }, 'chưa cất được thì chưa ghi');
    await wait(40);
  } finally { fs.readFileSync = read; fs.copyFileSync = copy; }
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file + '.hong', 'utf8')), { n: 'tốt' });
  assert.deepStrictEqual(openStore(file).value, { n: 'mới' });
});
test('danh sách bản thu hỏng thì không xóa ngay các bản thu', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thu-')), home = path.join(dir, 'ban-thu-tam'), { createRecordings } = require('../lib/record');
  fs.mkdirSync(home); fs.writeFileSync(path.join(home, 'danh-sach.json'), '{'); fs.writeFileSync(path.join(home, 'aa.pcm'), 'x');
  let t = Date.now(); const r = createRecordings({ dir, folder: dir, tools: {}, now: () => t });
  r.sweep(); assert.ok(fs.existsSync(path.join(home, 'aa.pcm')));
  t += 25 * 3600e3; r.sweep(); assert.ok(!fs.existsSync(path.join(home, 'aa.pcm')));
});
