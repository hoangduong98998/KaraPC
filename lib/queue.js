// Hàng chờ bài hát. Chỉ giữ dữ liệu, không biết gì về cửa sổ hay việc tải.
// Xoay vòng: mỗi bài được đánh số lượt của người chọn (bài đầu là lượt 1, bài sau là lượt 2...). Lượt nhỏ hát trước, nên ai chưa hát được lên trước.
// Người vào muộn bắt đầu từ lượt đang hát, không được hát bù cả loạt.
const { tr } = require('./lang');
const MAX = 100;
const text = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const personOf = (by) => text(by, 24).toLocaleLowerCase('vi');

function createQueue({ onChange = () => {} } = {}) {
  let items = [], current = null, seq = 0, fair = false, round = 1;
  const done = new Map(); // người chọn -> lượt gần nhất đã hát
  const at = (qid) => items.findIndex((i) => i.qid === qid);
  const make = (song) => ({
    qid: ++seq, type: song.type === 'file' ? 'file' : 'youtube', id: song.id || null, url: song.url || null,
    title: text(song.title, 200), channel: text(song.channel, 80), duration: Math.max(0, Math.round(+song.duration || 0)), by: text(song.by, 24), noVoice: !!song.noVoice, phone: song.phone || null,
  });
  const turnOf = (item, before) => Math.max(round, 1 + Math.max(done.get(personOf(item.by)) || 0, ...before.filter((x) => personOf(x.by) === personOf(item.by)).map((x) => x.turn)));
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
      if (current) { round = Math.max(round, current.pin ? 0 : current.turn); const who = personOf(current.by); done.set(who, Math.max(done.get(who) || 0, current.turn)); }
      onChange();
      return current;
    },
    rename(match, title) { for (const i of [current, ...items]) if (i && match(i)) i.title = text(title, 200); onChange(); },
  };
}

module.exports = { createQueue };
