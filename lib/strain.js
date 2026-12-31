// Theo dõi màn chiếu có bị khựng không, để phần mềm tự hợp với mọi TV và mọi máy.
// Mỗi giây màn chiếu báo đã phát bao nhiêu hình và bỏ bao nhiêu. Bỏ nhiều thì phần mềm nhẹ tay: việc chạy ngầm (lấy nốt, đọc chữ, tách giọng cho bài sau) chậm lại,
// và khung xem lại ở bảng điều khiển tự phát file bài thay vì chép hình từ màn chiếu.
const BAD = 0.1, FINE = 0.02, CALM = 12, LONGEST = 300; // CALM: chừng này giây liền không khựng thì trở lại như thường
const SETTLE = 5000; // vừa vào bài hoặc TV vừa đổi chế độ thì hình nào cũng khựng vài giây, không tính

// weak: các chế độ màn hình từng làm máy này đuối sức, kèm tên card lúc đó. Bài mới gặp lại đúng cặp đó thì nhường ngay từ đầu.
function createStrain({ now = Date.now, weak = [], card = () => '', onChange = () => {}, onWeak = () => {} } = {}) {
  let easy = false, last = [], good = 0, calm = CALM, eased = -Infinity, from = 0, mode = '', hz = 0, known = new Set(weak);
  const pairNow = () => `${mode} ${card()}`.trim();
  function set(next, why) { if (next === easy) return; easy = next; last = []; good = 0; if (!next) eased = now(); onChange(easy, why); }
  return {
    easy: () => easy,
    mode: () => mode,
    // Bài mới lên màn chiếu, hoặc TV đổi chế độ. screen: chế độ của màn hình đang chiếu, ví dụ "3840x2160@60". Rỗng là không chiếu ra ngoài.
    begin(screen) { mode = screen; hz = +screen.split('@')[1] || 0; last = []; good = 0; from = now() + SETTLE; if (!mode) set(false, 'không chiếu'); else if (known.has(pairNow())) set(true, 'màn hình này từng làm máy đuối sức'); },
    sample({ frames, dropped, seconds = 1 }) {
      if (!mode || !(frames > 0) || now() < from) return;
      // Video 60 hình trên màn hình 50 Hz thì mỗi giây phải bỏ 10 hình, máy khỏe mấy cũng vậy.
      const spare = hz ? Math.max(0, frames - hz * seconds) : 0, share = Math.max(0, dropped - spare) / frames;
      last = [...last, share].slice(-3); good = share < FINE ? good + 1 : 0;
      if (!easy && share > BAD && last.filter((x) => x > BAD).length >= 2) {
        calm = now() - eased < 60_000 ? Math.min(LONGEST, calm * 2) : CALM; // vừa trở lại như thường đã khựng tiếp thì lần sau đợi lâu hơn
        if (!known.has(pairNow())) { known.add(pairNow()); onWeak([...known]); }
        set(true, `bỏ ${dropped}/${frames} hình`);
      } else if (easy && good >= calm) set(false, 'đã mượt');
    },
  };
}
module.exports = { createStrain };
