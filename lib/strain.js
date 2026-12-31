// Theo dõi màn hình chiếu có bị khựng không, để phần mềm tự hợp với mọi TV và mọi máy.
// Mỗi giây màn chiếu báo đã phát bao nhiêu hình và bỏ bao nhiêu. Bỏ nhiều thì giảm việc phụ theo từng bậc:
// 1: khung xem lại ở bảng điều khiển tự phát file bài, thôi chép hình từ TV. 2: việc chạy ngầm cũng chậm lại.
const BAD = 0.06, FINE = 0.02, CALM = 12, LONGEST = 300; // CALM: chừng này giây liền không khựng thì bớt một bậc

// weak: các chế độ màn hình từng làm máy này đuối sức, bài mới ở chế độ đó thì bắt đầu luôn ở bậc 1.
function createStrain({ now = Date.now, weak = [], onChange = () => {}, onWeak = () => {} } = {}) {
  let level = 0, last = [], good = 0, calm = CALM, since = 0, eased = -Infinity, mode = '', known = new Set(weak);
  function set(next, why) { if (next === level) return; const up = next > level; level = next; last = []; good = 0; since = now(); if (!up) eased = now(); onChange(level, why); }
  return {
    level: () => level,
    // Bài mới lên màn chiếu. screen: chế độ của màn hình đang chiếu, ví dụ "3840x2160@60". Rỗng là không chiếu ra ngoài.
    begin(screen) { mode = screen; last = []; good = 0; if (!mode) set(0, 'không chiếu'); else if (known.has(mode) && !level) set(1, 'màn hình này từng làm máy đuối sức'); },
    sample({ frames, dropped }) {
      if (!mode || !(frames > 0)) return;
      const share = dropped / frames;
      last = [...last, share].slice(-3); good = share < FINE ? good + 1 : 0;
      if (share > BAD && last.filter((x) => x > BAD).length >= 2 && level < 2 && now() - since > 3000) {
        if (!level) { calm = now() - eased < 60_000 ? Math.min(LONGEST, calm * 2) : CALM; if (!known.has(mode)) { known.add(mode); onWeak([...known]); } } // vừa trở lại bình thường đã khựng tiếp thì lần sau đợi lâu hơn
        set(level + 1, `bỏ ${dropped}/${frames} hình`);
      } else if (level && good >= calm) set(level - 1, 'đã mượt');
    },
  };
}
module.exports = { createStrain };
