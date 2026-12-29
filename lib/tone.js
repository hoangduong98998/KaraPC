// Nút tông nam, tông nữ: cần nâng hay hạ mấy nửa cung để bài hợp giọng nam hoặc giọng nữ.
// Biết bài đang là tông nào nhờ tên video ("tone nam", "tone nữ"), hoặc nhờ các nốt ca sĩ hát.
const { fold } = require('./library');
const CENTER = { nam: 57, nu: 64 }; // cao độ giữa quãng dễ hát của người hát nghiệp dư, tính theo số MIDI (La 3 và Mi 4)
// Hát lệch một quãng tám vẫn đúng tông, nên luôn chọn cách đổi ít nhất, trong khoảng 6 nửa cung.
const wrap = (d) => { const x = ((((Math.round(d) + 6) % 12) + 12) % 12) - 6; return x === -6 && d > 0 ? 6 : x; };
function toneOf(title) { const t = fold(title); if (/\bton[eg]? (nam|nu)\W+(nam|nu)\b/.test(t)) return null; const nam = /\bton[eg]? nam\b/.test(t), nu = /\bton[eg]? nu\b/.test(t); return nam === nu ? null : nam ? 'nam' : 'nu'; }
// notes: [[giây, dài, cao độ], ...] hoặc null. Trả về null khi chưa biết bài đang là tông nào.
function shiftFor(who, title, notes = null) {
  const tone = toneOf(title);
  if (tone) return tone === who ? 0 : wrap(CENTER[who] - CENTER[tone]);
  if (!notes || notes.length < 20) return null;
  const all = [...notes].sort((a, b) => a[2] - b[2]), total = all.reduce((s, n) => s + n[1], 0); let sum = 0;
  const mid = all.find((n) => (sum += n[1]) >= total / 2)[2];
  return wrap(CENTER[who] - mid);
}
module.exports = { shiftFor, toneOf };
