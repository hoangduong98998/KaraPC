const test = require('node:test');
const assert = require('node:assert');
const { keyOf, pickStage, pickControl } = require('../lib/displays');

const laptop = { id: 1, label: '', width: 1536, height: 864, primary: false };
const hdmi = { id: 2, label: 'TV-HDMI', width: 1920, height: 1080, primary: true };

test('chiếu ra HDMI kể cả khi HDMI là màn hình chính', () => {
  assert.equal(pickStage([laptop, hdmi]).id, 2);
  assert.equal(pickControl([laptop, hdmi], 2).id, 1);
});
test('chiếu ra HDMI khi laptop là màn hình chính', () => {
  const a = { ...laptop, primary: true }, b = { ...hdmi, primary: false };
  assert.equal(pickStage([a, b]).id, 2);
  assert.equal(pickControl([a, b], 2).id, 1);
});
test('dùng cờ internal khi laptop có tên', () => {
  const a = { ...laptop, label: 'Color LCD', internal: true };
  assert.equal(pickStage([hdmi, a]).id, 2);
});
test('ưu tiên màn hình người dùng đã chọn, bỏ qua khi đã rút ra', () => {
  assert.equal(pickStage([laptop, hdmi], keyOf(laptop)).id, 1);
  assert.equal(pickControl([laptop, hdmi], 1).id, 2);
  assert.equal(pickStage([laptop, hdmi], 'TV cũ|3840x2160').id, 2);
});
test('ba màn hình: chọn màn hình ngoài không phải màn hình chính', () => {
  assert.equal(pickStage([laptop, hdmi, { id: 3, label: 'TV', width: 3840, height: 2160, primary: false }]).id, 3);
});
test('một màn hình thì không có chỗ chiếu', () => assert.equal(pickStage([laptop]), null));
