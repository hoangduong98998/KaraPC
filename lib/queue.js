// Hàng chờ bài hát. Chỉ giữ dữ liệu, không biết gì về cửa sổ hay việc tải.
// Xoay vòng: mỗi bài được đánh số lượt của người chọn (bài đầu là lượt 1, bài sau là lượt 2...). Lượt nhỏ hát trước, nên ai chưa hát được lên trước.
// Người vào muộn bắt đầu từ lượt đang hát, không được hát bù cả loạt. Bài hai người cùng hát tính là một lượt của cả hai.
const { tr } = require('./lang');
const { pair } = require('./people');
const MAX = 100;
const text = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const peopleOf = (x) => [x.by, ...(x.by2 ? [x.by2] : [])].map((by) => by.toLocaleLowerCase('vi'));

function createQueue({ onChange = () => {} } = {}) {
  let items = [], current = null, seq = 0, fair = false, round = 1;
  const done = new Map(); // người chọn -> lượt gần nhất đã hát
  const at = (qid) => items.findIndex((i) => i.qid === qid);
  const make = (song) => ({
    qid: ++seq, type: song.type === 'file' ? 'file' : 'youtube', id: song.id || null, url: song.url || null,
    title: text(song.title, 200), channel: text(song.channel, 80), duration: Math.max(0, Math.round(+song.duration || 0)), ...pair(song.by, song.by2), noVoice: !!song.noVoice, phone: song.phone || null,
  });
  function turnOf(item, before) {
    const who = peopleOf(item);
    return Math.max(round, 1 + Math.max(...who.map((p) => done.get(p) || 0), ...before.filter((x) => peopleOf(x).some((p) => who.includes(p))).map((x) => x.turn)));
  }
  let before = []; // lượt của những người đang hát trước khi tính bài này, để sửa tên thì trả lại được
  const sang = (item) => { before = peopleOf(item).map((who) => [who, done.get(who)]); for (const who of peopleOf(item)) done.set(who, Math.max(done.get(who) || 0, item.turn)); };
  return {
    list: () => items,
    current: () => current,
    next: () => items[0] || null,
    fair: () => fair,
    // Bật xoay vòng thì xếp lại một lần. Sau đó chỉ chèn bài mới vào đúng chỗ, thứ tự bạn tự kéo vẫn được giữ.
    setFair(on) {
      if (!!on === fair) return;
      fair = !!on;
      if (fair) { items.forEach((x, i) => { x.turn = turnOf(x, items.slice(0, i)); }); items = [...items].sort((a, b) => !!b.pin - !!a.pin || (a.pin ? 0 : a.turn - b.turn)); }
      onChange();
    },
    add(song, { first = false } = {}) {
      if (items.length >= MAX) throw new Error(tr('Hàng chờ đã đầy.'));
      const item = make(song);
      item.turn = turnOf(item, items);
      if (first) { item.pin = true; items.unshift(item); } else {
        const i = fair ? items.findIndex((x) => !x.pin && x.turn > item.turn) : -1;
        items.splice(i < 0 ? items.length : i, 0, item);
      }
      onChange();
      return item;
    },
    remove(qid) { const i = at(qid); if (i < 0) return null; const [item] = items.splice(i, 1); onChange(); return item; },
    move(qid, step) { const i = at(qid); return i >= 0 && this.place(qid, i + Math.sign(step)); },
    // Kéo một bài tới vị trí mới, tính từ 0.
    place(qid, to) {
      const i = at(qid);
      if (i < 0 || !Number.isInteger(to) || to < 0 || to >= items.length || to === i) return false;
      items.splice(to, 0, ...items.splice(i, 1));
      onChange();
      return true;
    },
    toFront(qid) { const i = at(qid); if (i >= 0) items[i].pin = true; if (i > 0) { items.unshift(...items.splice(i, 1)); onChange(); } return i >= 0; },
    // Lấy bài đầu hàng ra hát. Trả về null khi hết bài.
    take() {
      current = items.shift() || null;
      if (current) { round = Math.max(round, current.pin ? 0 : current.turn); sang(current); }
      onChange();
      return current;
    },
    // Ghi lại ai hát một bài đang chờ hoặc đang hát. Lượt được tính lại theo tên mới, còn chỗ trong hàng thì giữ nguyên.
    sing(qid, by, by2) {
      const i = at(qid), item = i >= 0 ? items[i] : current?.qid === qid ? current : null;
      if (!item) return null;
      Object.assign(item, pair(by, by2));
      if (i >= 0) item.turn = turnOf(item, items.slice(0, i)); else { for (const [who, turn] of before) if (turn === undefined) done.delete(who); else done.set(who, turn); sang(item); }
      onChange();
      return item;
    },
    rename(match, title) { for (const i of [current, ...items]) if (i && match(i)) i.title = text(title, 200); onChange(); },
  };
}

module.exports = { createQueue };
