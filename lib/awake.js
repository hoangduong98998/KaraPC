// Giữ cho Windows không tắt màn hình và không tự khóa máy lúc đang hát: mọi người chọn bài bằng điện thoại, không ai động vào chuột nên Windows tưởng máy bỏ không.
// Đang chiếu mà chưa hát thì chỉ giữ thêm một giờ kể từ lần dùng cuối, để quên tắt thì TV vẫn được nghỉ.
const REST = 60 * 60 * 1000;
function createAwake({ blocker, now = Date.now, playing, projecting }) {
  let id = null, used = now();
  return {
    used() { used = now(); this.check(); },
    check() {
      if (playing()) used = now();
      const want = playing() || (projecting() && now() - used < REST);
      if (want && id === null) id = blocker.start('prevent-display-sleep'); else if (!want && id !== null) { blocker.stop(id); id = null; }
      return want;
    },
  };
}
module.exports = { createAwake };
