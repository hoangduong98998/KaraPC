const test = require('node:test');
const assert = require('node:assert');
const { createAwake } = require('../lib/awake');
test('đang hát hoặc vừa dùng lúc đang chiếu thì giữ màn hình sáng, bỏ không một giờ thì thôi', () => {
  let t = 0, playing = false, projecting = false; const calls = [], HOUR = 3600e3;
  const a = createAwake({ blocker: { start: (kind) => { calls.push(kind); return 7; }, stop: (id) => calls.push(id) }, now: () => t, playing: () => playing, projecting: () => projecting });
  a.check(); assert.deepEqual(calls, []); // chưa chiếu, chưa hát
  playing = true; a.check(); a.check(); assert.deepEqual(calls, ['prevent-display-sleep']); playing = false; a.check(); assert.deepEqual(calls, ['prevent-display-sleep', 7]);
  calls.length = 0; projecting = true; a.check(); t += HOUR - 1; a.check(); assert.deepEqual(calls, ['prevent-display-sleep']); t += 1; a.check(); assert.deepEqual(calls, ['prevent-display-sleep', 7]);
  a.used(); assert.equal(calls.length, 3); playing = true; t += 5 * HOUR; a.check(); playing = false; t += HOUR / 2; a.check(); assert.equal(calls.length, 3); // hát lâu thì giờ nghỉ tính từ lúc hát xong
});
