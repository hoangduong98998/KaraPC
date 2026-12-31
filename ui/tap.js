// Bấm vào hình một bài để chọn bài đó. Trên màn hình cảm ứng, ngón tay phải đặt xuống rồi nhấc lên tại chỗ mới tính là chọn:
// vuốt để cuộn, chạm để dừng trang đang trôi hay giữ lâu đều không tính. Các nút nằm trên hình vẫn làm việc riêng của nó.
const FAR = 10, LONG = 700, DRIFT = 150; // xê dịch tối đa (điểm ảnh), giữ lâu nhất, và trang phải đứng yên bao lâu trước khi chạm (mili giây)
let moved = -Infinity;
const now = () => performance.now();
addEventListener('scroll', () => { moved = now(); }, { capture: true, passive: true });
export function onTap(box, choose) {
  let press = null; // lần đặt tay gần nhất, null khi bấm bằng chuột
  box.addEventListener('pointerdown', (e) => { press = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY, at: now(), still: now() - moved > DRIFT }; });
  box.addEventListener('pointercancel', () => { if (press) press.still = false; }); // trình duyệt nhận ra đây là cử động cuộn
  box.addEventListener('click', (e) => {
    const p = press; press = null;
    if (e.target.closest('button')) return;
    if (p && !(p.still && moved < p.at && now() - p.at < LONG && Math.hypot(e.clientX - p.x, e.clientY - p.y) < FAR)) return;
    choose();
  });
}
