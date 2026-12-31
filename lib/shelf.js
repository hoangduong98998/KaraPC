// Kho bài đã tải. Mỗi dòng là một bài, gồm video, tiếng của bản đối chứng, phần đã tách giọng và phần đã đổi sang MP4 của bài đó.
// Bài quá hạn giữ thì xóa. Kho vượt dung lượng cho phép thì xóa bài lâu chưa hát nhất trước.
const { tr } = require('./lang');
const HOUR = 60 * 60 * 1000, GB = 1e9;
const KEEPS = [24, 72, 168, 720, 0]; // số giờ giữ bài, 0 là không tự xóa
const ROOMS = [5, 10, 20, 50, 100, 0]; // số GB cho phép, 0 là không giới hạn

// limits: () => ({ keep: số giờ, room: số GB, from: thời điểm sớm nhất được tính là đã giữ }). busy: () => Set mã các bài đang phát và đang chờ hát, không bao giờ xóa.
function createShelf({ downloader, splitter, converter = null, partner = null, library, limits, busy = () => new Set(), now = Date.now, onLog = () => {} }) {
  const extras = [['split', splitter], ['remade', converter], ['ref', partner]].filter(([, x]) => x); // các phần đi kèm bài
  function list({ keep, from = 0 } = limits()) {
    const inUse = busy(), all = new Map();
    for (const v of downloader.list()) { const old = v.title ? null : library.get(v.id); all.set(v.id, { ...v, title: v.title || old?.title || tr('Bài không rõ tên'), channel: v.channel || old?.channel || '', duration: v.duration || old?.duration || 0, key: v.id, used: Math.max(v.at, v.sung), video: true, split: false }); }
    for (const [part, from] of extras) for (const s of from.list()) {
      const old = library.get(s.key), item = all.get(s.key) || { key: s.key, id: old?.id || null, title: old?.title || tr('Bài không rõ tên'), channel: old?.channel || '', duration: old?.duration || 0, bytes: 0, at: s.used, sung: 0, used: 0, video: false, split: false };
      all.set(s.key, { ...item, bytes: item.bytes + s.bytes, used: Math.max(item.used, s.used), [part]: true });
    }
    return [...all.values()].map((x) => ({ ...x, busy: inUse.has(x.key), until: keep ? Math.max(x.used, from) + keep * HOUR : null })).sort((a, b) => b.used - a.used);
  }
  const size = (items) => items.reduce((sum, x) => sum + x.bytes, 0);
  // Trả về các bài đã xóa hẳn. Phần tách giọng còn đang dùng thì giữ nguyên cả bài, lần dọn sau xóa tiếp.
  const drop = (items) => items.filter((x) => !x.busy && extras.every(([part, from]) => !x[part] || from.remove(x.key)) && (!x.video || downloader.remove([x.id]).length) && (partner?.leave?.(x.key), true));
  // Các bài phải xóa để đúng thời gian giữ và dung lượng cho phép. stuck: bài vừa thử mà chưa xóa được.
  function extra(set = limits(), stuck = new Set()) {
    const all = list(set), free = all.filter((x) => !x.busy && !stuck.has(x.key)), out = free.filter((x) => x.until !== null && x.until <= now());
    let over = set.room ? size(all) - size(out) - set.room * GB : 0;
    for (const x of free.filter((x) => !out.includes(x)).reverse()) { if (over <= 0) break; out.push(x); over -= x.bytes; }
    return out;
  }
  const total = (items) => ({ count: items.length, bytes: size(items) });
  return {
    list,
    summary() { const all = list(); return { ...total(all), last: all[0]?.used || 0 }; },
    // Nếu đổi sang mức này thì mất những bài nào.
    preview: (set) => total(extra({ ...limits(), ...set })),
    // Bấm xóa bằng tay. kept: số bài phải giữ lại vì đang phát hoặc đang chờ hát.
    remove(keys) {
      const want = new Set(keys), items = list().filter((x) => want.has(x.key)), gone = drop(items);
      if (gone.length) onLog('xóa bài đã tải', { removed: gone.length });
      return { ...total(gone), kept: items.length - gone.length };
    },
    touch(key) { downloader.touch(key); for (const [, from] of extras) from.touch(key); },
    // Tự dọn: chạy khi mở phần mềm, sau mỗi bài và mỗi 5 phút.
    tidy() {
      const gone = [], stuck = new Set();
      for (let want = extra(); want.length; want = extra(limits(), stuck)) { const done = drop(want); gone.push(...done); for (const x of want) if (!done.includes(x)) stuck.add(x.key); }
      if (gone.length) onLog('tự dọn bài đã tải', { removed: gone.length });
      return total(gone);
    },
  };
}

module.exports = { createShelf, KEEPS, ROOMS };
