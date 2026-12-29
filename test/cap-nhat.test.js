const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { createUpdater } = require('../lib/update'), { latest, about } = require('../lib/about');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (ok) => { for (let i = 0; i < 300 && !ok(); i++) await wait(10); assert.ok(ok()); };
const body = Buffer.from('bộ cài thử '.repeat(5000)), sha = crypto.createHash('sha256').update(body).digest('hex');
const make = (more = {}) => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cap-nhat-')), 'cap-nhat'), ran = [], seen = [], calls = [];
  const file = { url: 'https://x/a.exe', size: body.length, sha }, found = { version: '1.3.0', newer: true, file };
  const u = createUpdater({ dir, version: '1.2.0', latest: async () => found, fetch: async (url) => { calls.push(url); return new Response(body); }, run: (...a) => ran.push(a), pause: 10, onChange: (v) => seen.push(v), ...more });
  return { u, dir, ran, seen, calls, found, file, setup: path.join(dir, 'KaraPC-Setup-1.3.0.exe') };
};
test('tự cập nhật: tải đúng bộ cài, đúng mã thì chờ cài, đóng phần mềm mới chạy', async () => {
  const { u, ran, seen, setup, dir, calls } = make(); assert.equal(u.install(), false); await u.check(true);
  assert.deepEqual(u.view(), { step: 'ready', version: '1.3.0', percent: 100 }); assert.ok(seen.some((v) => v.step === 'load')); assert.ok(u.pending() && fs.readFileSync(setup).equals(body)); assert.deepEqual(fs.readdirSync(dir), ['KaraPC-Setup-1.3.0.exe']); assert.equal(ran.length, 0);
  await u.check(); assert.equal(calls.length, 1); // đã có rồi thì không tải lại
  assert.equal(u.install(), true); assert.deepEqual(ran, [[setup, ['/S', '--updated']]]); u.install({ reopen: true }); assert.deepEqual(ran[1][1], ['/S', '--updated', '--force-run']);
});
test('tự cập nhật: bộ cài sai mã, sai cỡ hoặc bị đổi sau khi tải thì không chạy', async () => {
  for (const wrong of [{ sha: 'a'.repeat(64) }, { size: body.length - 1 }, { size: body.length + 1 }]) { const { u, file, dir } = make(); Object.assign(file, wrong); await assert.rejects(u.check(true), /không đúng/); assert.ok(!u.pending() && !u.install()); assert.deepEqual(fs.readdirSync(dir), []); assert.equal(u.view().step, ''); }
  const { u, ran, setup } = make(); await u.check(true); fs.appendFileSync(setup, 'x'); assert.equal(u.install(), false); assert.equal(ran.length, 0);
});
test('tự cập nhật: đang hát thì chưa tải, bấm tay thì tải ngay, tắt thì thôi', async () => {
  let singing = true; const a = make({ busy: () => singing }); a.u.follow(true, 0); await wait(80); assert.equal(a.calls.length, 0); singing = false; await until(() => a.u.pending()); a.u.follow(false);
  const b = make({ busy: () => true, pause: 60000 }); b.u.follow(true, 0); await wait(30); assert.equal(b.calls.length, 0); await b.u.check(true); assert.ok(b.u.pending()); b.u.follow(false);
  const c = make({ busy: () => true }); c.u.follow(true, 0); await wait(30); c.u.follow(false); await wait(40); assert.equal(c.calls.length, 0);
});
test('tự cập nhật: không tự cài được thì chỉ mời mở trang tải, cài hỏng hai lần thì thôi', async () => {
  for (const more of [{ canInstall: false }, { latest: async () => ({ version: '1.3.0', newer: true, file: null }) }]) { const { u, calls } = make(more); await u.check(true); assert.equal(u.view().step, 'page'); assert.ok(!u.pending() && !calls.length); }
  const { u, dir, found } = make(); await u.check(true); u.install(); u.install();
  const again = make({ dir }); await again.u.check(true); assert.equal(again.u.view().step, 'page'); assert.ok(!again.u.pending());
  const later = make({ dir, latest: async () => ({ ...found, version: '1.3.1' }) }); await later.u.check(true); assert.equal(later.u.view().step, 'ready'); assert.ok(!fs.existsSync(path.join(dir, 'KaraPC-Setup-1.3.0.exe')));
});
test('tự cập nhật: dọn bộ cài đã cài xong và file tải dở, giữ bản đang chờ', () => {
  const { u, dir } = make(); u.tidy(); fs.mkdirSync(dir, { recursive: true }); for (const n of ['KaraPC-Setup-1.2.0.exe', 'KaraPC-Setup-1.1.0.exe', 'KaraPC-Setup-1.3.0.exe', 'KaraPC-Setup-1.3.0.exe.tam', 'lan-thu.json']) fs.writeFileSync(path.join(dir, n), '');
  u.tidy(); assert.deepEqual(fs.readdirSync(dir).sort(), ['KaraPC-Setup-1.3.0.exe', 'lan-thu.json']);
});
test('tự cập nhật: chỉ nhận bộ cài đúng tên, đúng kho và có mã của GitHub', async () => {
  const home = `https://github.com/${about.repo}/releases/download/v9.0.0/KaraPC-Setup-9.0.0.exe`, good = { name: 'KaraPC-Setup-9.0.0.exe', size: 10, digest: `sha256:${sha}`, browser_download_url: home };
  const ask = async (assets) => (await latest({ now: '1.2.0', fetch: async () => ({ status: 200, ok: true, json: async () => ({ tag_name: 'v9.0.0', assets }) }) })).file;
  assert.deepEqual(await ask([{ name: 'khac.txt' }, good]), { url: home, size: 10, sha });
  for (const bad of [{ name: 'KaraPC-Setup-8.0.0.exe' }, { digest: null }, { digest: 'md5:1' }, { size: 0 }, { browser_download_url: 'https://github.com/khac/KaraPC/releases/download/v9.0.0/KaraPC-Setup-9.0.0.exe' }]) assert.equal(await ask([{ ...good, ...bad }]), null);
  assert.equal(await ask(undefined), null);
});
test('mọi file mã nguồn đọc được, vì GitHub đăng thẳng bản mới cho người dùng khi các mục này đạt', () => {
  const root = path.join(__dirname, '..'), { execFileSync } = require('child_process'), list = (d) => fs.readdirSync(path.join(root, d)).filter((n) => /\.m?js$/.test(n)).map((n) => path.join(root, d, n));
  const ui = (f) => path.dirname(f) === path.join(root, 'ui') || f.endsWith('.mjs');
  for (const f of [...list('.'), ...list('lib'), ...list('ui')]) execFileSync(process.execPath, ['--check', `--input-type=${ui(f) ? 'module' : 'commonjs'}`, '-'], { input: fs.readFileSync(f), stdio: ['pipe', 'ignore', 'pipe'] });
});
