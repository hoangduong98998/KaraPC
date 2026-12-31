// Theo dõi màn chiếu có bị khựng không, để phần mềm tự hợp với mọi TV và mọi máy.
// Mỗi giây màn chiếu báo đã phát bao nhiêu hình và bỏ bao nhiêu. Bỏ nhiều thì phần mềm nhẹ tay: việc chạy ngầm (lấy nốt, đọc chữ, tách giọng cho bài sau) chậm lại,
// và khung xem lại ở bảng điều khiển tự phát file bài thay vì chép hình từ màn chiếu.
// Đã nhẹ tay thì giữ tới hết bài: đo trên Intel UHD 630, hễ trở lại như thường giữa bài là pháo hoa kế tiếp làm khựng ngay.
const BAD = 0.1;
const REST = 900; // giây. Nhẹ tay mà mượt liền chừng này thì bài sau thử lại kiểu thường, vì có khi lúc đó chỉ vướng một phần mềm khác như điều khiển máy từ xa
const SETTLE = 5000; // vừa vào bài hoặc TV vừa đổi chế độ thì hình nào cũng khựng vài giây, không tính

// weak: các chế độ màn hình từng làm máy này đuối sức, kèm tên card lúc đó. Bài mới gặp lại đúng cặp đó thì nhẹ tay ngay từ đầu.
function createStrain({ now = Date.now, weak = [], card = () => '', onChange = () => {}, onWeak = () => {} } = {}) {
  let easy = false, last = [], calm = 0, from = 0, mode = '', hz = 0, old = '';
  const known = new Set(weak), rests = new Map(); // rests: cặp nào thử lại mà vẫn đuối thì lần sau đợi lâu gấp đôi
  const pairNow = () => `${mode} ${card()}`.trim();
  function set(next, why) { if (next !== easy) { easy = next; onChange(easy, why); } }
  return {
    easy: () => easy,
    mode: () => mode,
    // Bài mới lên màn chiếu, hoặc TV đổi chế độ. screen: chế độ của màn hình đang chiếu, ví dụ "3840x2160@60". Rỗng là không chiếu ra ngoài.
    begin(screen) {
      mode = screen; hz = +screen.split('@')[1] || 0; last = []; from = now() + SETTLE;
      if (mode && pairNow() !== old) { old = pairNow(); calm = 0; }
      const tired = !!mode && known.has(pairNow()); set(tired, tired ? 'màn hình này từng làm máy đuối sức' : mode ? 'thử lại như thường' : 'không chiếu');
    },
    sample({ frames, dropped, seconds = 1 }) {
      if (!mode || !(frames > 0) || now() < from) return;
      // Video 60 hình trên màn hình 50 Hz thì mỗi giây phải bỏ 10 hình, máy khỏe mấy cũng vậy.
      const spare = hz ? Math.max(0, frames - hz * seconds) : 0, bad = Math.max(0, dropped - spare) / frames > BAD, pair = pairNow();
      last = [...last, bad].slice(-3);
      if (easy) {
        calm = bad ? 0 : calm + seconds;
        if (known.has(pair) && calm >= (rests.get(pair) || REST)) { known.delete(pair); rests.set(pair, (rests.get(pair) || REST) * 2); calm = 0; onWeak([...known]); }
      } else if (bad && last.filter(Boolean).length >= 2) {
        known.add(pair); calm = 0; onWeak([...known]); set(true, `bỏ ${dropped}/${frames} hình`);
      }
    },
  };
}
module.exports = { createStrain };
