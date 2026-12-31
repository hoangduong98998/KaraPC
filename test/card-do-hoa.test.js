const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { chooseCard, cardInUse } = require('../lib/graphics');
function fake() { const a = { flags: [], on: (name, fn) => { a[name] = fn; }, commandLine: { appendSwitch: (f) => a.flags.push(f) } }; return a; }
const open = (dir, version = '1.6.1', platform = 'win32') => { const app = fake(); return { app, ...chooseCard({ app, dir, version, platform }) }; };
test('trên Windows thì vẽ bằng card mạnh, hỏng giữa chừng thì lần mở sau để Windows tự chọn, bản mới thì thử lại', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const first = open(dir); assert.deepEqual(first.app.flags, ['force_high_performance_gpu']);
  first.app['child-process-gone']({}, { type: 'GPU', reason: 'clean-exit' }); first.app['child-process-gone']({}, { type: 'Utility', reason: 'crashed' }); assert.equal(open(dir).strong, true);
  first.app['child-process-gone']({}, { type: 'GPU', reason: 'crashed', exitCode: 1 });
  const second = open(dir); assert.equal(second.strong, false); assert.deepEqual(second.app.flags, []);
  assert.equal(open(dir, '1.6.2').strong, true); assert.equal(open(dir, '1.6.2', 'linux').strong, false);
});
test('đọc tên card đang vẽ', async () => {
  const app = (glRenderer, gpuDevice = [{}, { active: true, deviceString: 'Card B' }]) => ({ getGPUInfo: async () => ({ gpuDevice, auxAttributes: { glRenderer } }) });
  assert.deepEqual(await cardInUse(app('ANGLE (NVIDIA, NVIDIA GeForce GTX 1050 (0x00001C8D) Direct3D11 vs_5_0 ps_5_0, D3D11)')), { name: 'NVIDIA GeForce GTX 1050', cards: 2 });
  assert.deepEqual(await cardInUse(app('ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)', [{}])), { name: 'Intel(R) UHD Graphics 630', cards: 1 });
  assert.equal((await cardInUse(app(''))).name, 'Card B');
});
