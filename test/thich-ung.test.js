const test = require('node:test');
const assert = require('node:assert');
const { createStrain } = require('../lib/strain');
function setup(weak) {
  const s = { t: 1e6, seen: [], weak: null, card: '' };
  s.strain = createStrain({ now: () => s.t, weak, card: () => s.card, onChange: (on) => s.seen.push(on), onWeak: (w) => { s.weak = w; } });
  s.run = (seconds, dropped, frames = 60) => { for (let i = 0; i < seconds; i++) { s.t += 1000; s.strain.sample({ frames, dropped }); } };
  s.begin = (screen) => { s.strain.begin(screen); s.t += 5000; };
  return s;
}
test('màn chiếu mượt thì không đổi gì, khựng một giây lẻ cũng không', () => {
  const s = setup(); s.begin('1920x1080@60'); s.run(30, 0); s.run(1, 30); s.run(30, 0); assert.deepEqual(s.seen, []); assert.equal(s.weak, null);
});
test('khựng liền hai giây thì việc ngầm nhường, hết khựng một lúc thì trở lại', () => {
  const s = setup(); s.begin('3840x2160@60'); s.run(2, 20); assert.deepEqual(s.seen, [true]); assert.deepEqual(s.weak, ['3840x2160@60']);
  s.run(11, 0); assert.deepEqual(s.seen, [true]); s.run(1, 0); assert.deepEqual(s.seen, [true, false]);
});
test('trở lại như thường mà khựng ngay thì lần sau đợi lâu hơn', () => {
  const s = setup(); s.begin('a'); s.run(2, 20); s.run(12, 0); assert.equal(s.strain.easy(), false);
  s.run(2, 20); s.run(12, 0); assert.equal(s.strain.easy(), true); s.run(12, 0); assert.equal(s.strain.easy(), false);
});
test('vài giây đầu bài và ngay sau khi TV đổi chế độ thì không tính', () => {
  const s = setup(); s.strain.begin('3840x2160@60'); s.run(4, 40); s.run(10, 0); s.strain.begin('1920x1080@120'); s.run(4, 40); s.run(10, 0); assert.deepEqual(s.seen, []);
});
test('video nhiều hình hơn số lần quét của màn hình thì phần bỏ tự nhiên không tính', () => {
  const s = setup(); s.begin('3840x2160@50'); s.run(20, 10); assert.deepEqual(s.seen, []); s.begin('3840x2160@30'); s.run(20, 30); assert.deepEqual(s.seen, []); s.run(2, 45); assert.deepEqual(s.seen, [true]);
});
test('màn hình từng làm máy đuối sức: bài mới nhường luôn, màn hình khác thì không', () => {
  const s = setup(['3840x2160@60']); s.begin('3840x2160@60'); assert.deepEqual(s.seen, [true]); s.begin(''); assert.deepEqual(s.seen, [true, false]); s.begin('1920x1080@60'); assert.deepEqual(s.seen, [true, false]);
});
test('nhớ kèm tên card: từng đuối trên card yếu thì sang card mạnh vẫn chạy như thường', () => {
  const s = setup(); s.card = 'Intel'; s.begin('3840x2160@60'); s.run(2, 20); assert.deepEqual(s.weak, ['3840x2160@60 Intel']); s.run(12, 0); s.seen.length = 0;
  s.card = 'GTX'; s.begin('3840x2160@60'); assert.deepEqual(s.seen, []); s.run(20, 5); assert.deepEqual(s.seen, []); // lác đác vài hình thì mắt không thấy
  s.card = 'Intel'; s.begin('3840x2160@60'); assert.deepEqual(s.seen, [true]);
});
test('không chiếu ra ngoài thì không theo dõi', () => { const s = setup(); s.begin(''); s.run(20, 30); assert.deepEqual(s.seen, []); });
