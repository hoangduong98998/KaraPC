const test = require('node:test');
const assert = require('node:assert');
const { createStrain } = require('../lib/strain');
function setup(weak) {
  const s = { t: 1e6, seen: [], weak: null };
  s.strain = createStrain({ now: () => s.t, weak, onChange: (n) => s.seen.push(n), onWeak: (w) => { s.weak = w; } });
  s.run = (seconds, dropped, frames = 60) => { for (let i = 0; i < seconds; i++) { s.t += 1000; s.strain.sample({ frames, dropped }); } };
  return s;
}
test('màn chiếu mượt thì không đổi gì, khựng một giây lẻ cũng không', () => {
  const s = setup(); s.strain.begin('1920x1080@60'); s.run(30, 0); s.run(1, 30); s.run(30, 0); assert.deepEqual(s.seen, []); assert.equal(s.weak, null);
});
test('khựng liền hai giây thì thôi chép hình, vẫn khựng thì chậm việc ngầm, hết khựng thì trở lại từng bậc', () => {
  const s = setup(); s.strain.begin('3840x2160@60'); s.run(2, 20); assert.deepEqual(s.seen, [1]); assert.deepEqual(s.weak, ['3840x2160@60']);
  s.run(3, 20); assert.deepEqual(s.seen, [1]); // đợi vài giây xem bậc 1 có đủ không
  s.run(3, 20); assert.deepEqual(s.seen, [1, 2]);
  s.run(12, 0); assert.deepEqual(s.seen, [1, 2, 1]); s.run(12, 0); assert.deepEqual(s.seen, [1, 2, 1, 0]);
});
test('trở lại bình thường mà khựng ngay thì lần sau đợi lâu hơn', () => {
  const s = setup(); s.strain.begin('a'); s.run(5, 20); assert.equal(s.strain.level(), 1); s.run(12, 0); assert.equal(s.strain.level(), 0);
  s.run(5, 20); s.run(12, 0); assert.equal(s.strain.level(), 1); s.run(12, 0); assert.equal(s.strain.level(), 0);
});
test('màn hình từng làm máy đuối sức: bài mới bắt đầu nhẹ luôn, màn hình khác thì không', () => {
  const s = setup(['3840x2160@60']); s.strain.begin('3840x2160@60'); assert.deepEqual(s.seen, [1]); s.strain.begin(''); assert.deepEqual(s.seen, [1, 0]); s.strain.begin('1920x1080@60'); assert.deepEqual(s.seen, [1, 0]);
});
test('không chiếu ra ngoài thì không theo dõi', () => { const s = setup(); s.strain.begin(''); s.run(20, 30); assert.deepEqual(s.seen, []); });
