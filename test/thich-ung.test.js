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
test('khựng liền hai giây thì nhẹ tay và giữ tới hết bài, bài sau cùng màn hình cũng vậy', () => {
  const s = setup(); s.begin('3840x2160@60'); s.run(2, 20); assert.deepEqual(s.seen, [true]); assert.deepEqual(s.weak, ['3840x2160@60']);
  s.run(300, 0); s.begin('3840x2160@60'); s.run(300, 0); assert.deepEqual(s.seen, [true]);
});
test('mượt liền 15 phút thì bài sau thử lại như thường, vẫn đuối thì lần sau đợi gấp đôi', () => {
  const s = setup(['a']); s.begin('a'); s.run(899, 0); assert.equal(s.weak, null); s.run(1, 0); assert.deepEqual(s.weak, []); assert.equal(s.strain.easy(), true); // vẫn giữ tới hết bài
  s.begin('a'); assert.equal(s.strain.easy(), false); s.run(2, 20); assert.equal(s.strain.easy(), true); assert.deepEqual(s.weak, ['a']);
  s.run(900, 0); s.begin('a'); assert.equal(s.strain.easy(), true); s.run(900, 0); s.begin('a'); assert.equal(s.strain.easy(), false);
});
test('nhẹ tay mà vẫn khựng thì đếm lại từ đầu', () => {
  const s = setup(['a']); s.begin('a'); s.run(800, 0); s.run(1, 20); s.run(800, 0); s.begin('a'); assert.equal(s.strain.easy(), true);
});
test('vài giây đầu bài và ngay sau khi TV đổi chế độ thì không tính', () => {
  const s = setup(); s.strain.begin('3840x2160@60'); s.run(4, 40); s.run(10, 0); s.strain.begin('1920x1080@120'); s.run(4, 40); s.run(10, 0); assert.deepEqual(s.seen, []);
});
test('video nhiều hình hơn số lần quét của màn hình thì phần bỏ tự nhiên không tính', () => {
  const s = setup(); s.begin('3840x2160@50'); s.run(20, 10); assert.deepEqual(s.seen, []); s.begin('3840x2160@30'); s.run(20, 30); assert.deepEqual(s.seen, []); s.run(2, 45); assert.deepEqual(s.seen, [true]);
});
test('màn hình từng làm máy đuối sức: bài mới nhẹ tay luôn, đổi sang màn hình khác thì thôi', () => {
  const s = setup(['3840x2160@60']); s.begin('3840x2160@60'); assert.deepEqual(s.seen, [true]); s.begin('1920x1080@60'); assert.deepEqual(s.seen, [true, false]); s.begin('3840x2160@60'); s.begin(''); assert.deepEqual(s.seen, [true, false, true, false]);
});
test('nhớ kèm tên card: từng đuối trên card yếu thì sang card mạnh vẫn chạy như thường', () => {
  const s = setup(); s.card = 'Intel'; s.begin('3840x2160@60'); s.run(2, 20); assert.deepEqual(s.weak, ['3840x2160@60 Intel']); s.seen.length = 0;
  s.card = 'GTX'; s.begin('3840x2160@60'); assert.deepEqual(s.seen, [false]); s.run(20, 5); assert.deepEqual(s.seen, [false]); // lác đác vài hình thì mắt không thấy
  s.card = 'Intel'; s.begin('3840x2160@60'); assert.deepEqual(s.seen, [false, true]);
});
test('không chiếu ra ngoài thì không theo dõi', () => { const s = setup(); s.begin(''); s.run(20, 30); assert.deepEqual(s.seen, []); });
