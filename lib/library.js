// Bài đã hát, bài yêu thích, danh sách riêng và bảng điểm, lưu trong một file để dễ sao lưu.
const fs = require('fs');
const crypto = require('crypto');
const { openStore } = require('./store');
const { tr } = require('./lang');
const { pair, both } = require('./people');
const MAX_SONGS = 1000, MAX_SCORES = 2000, MAX_LISTS = 40, MAX_IN_LIST = 500;
const text = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// Bỏ dấu để tìm "diem xua" ra "Diễm Xưa".
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
// Khớp khi có đủ các từ, hoặc khi gõ chữ cái đầu: "ntqe" ra "Ngày Tết quê em".
function matches(song, query) {
  const q = fold(query).trim();
  if (!q) return true;
  const all = fold(`${song.title} ${song.channel || ''}`), words = q.split(/\s+/);
  if (words.every((w) => all.includes(w))) return true;
  const initials = fold(song.title).split(/[^a-z0-9]+/).filter(Boolean).map((w) => w[0]).join('');
  return q.length >= 2 && /^[a-z0-9]+$/.test(q) && initials.includes(q);
}
// File trên máy không có mã nên lấy mã theo đường dẫn.
const keyOf = (song) => (song.type === 'file' ? 'f' + crypto.createHash('sha256').update(String(song.url)).digest('base64url').slice(0, 14) : song.id);

function createLibrary({ file, now = Date.now, onError = () => {} }) {
  const book = openStore(file, { onError });
  let { songs = {}, scores = [], lists = [] } = book.value || {};
  const save = () => book.save({ songs, scores, lists });
  const listOf = (id) => { const l = lists.find((x) => x.id === id); if (!l) throw new Error(tr('Không còn danh sách này.')); return l; };
  function entry(song) {
    const key = keyOf(song);
    songs[key] ??= { type: song.type, id: song.id || null, url: song.url || null, at: 0, times: 0, favorite: false };
    Object.assign(songs[key], { title: text(song.title, 200), channel: text(song.channel, 80), duration: Math.round(song.duration) || songs[key].duration || 0 });
    return songs[key];
  }
  function trim() {
    const used = new Set(lists.flatMap((l) => l.keys)), old = Object.entries(songs).filter(([k, s]) => !s.favorite && !used.has(k)).sort((a, b) => b[1].at - a[1].at).slice(MAX_SONGS);
    for (const [k] of old) delete songs[k];
  }
  const view = ([key, s]) => ({ key, type: s.type, id: s.id, title: s.title, channel: s.channel, duration: s.duration, times: s.times, favorite: s.favorite });
  const best = (list) => [...list].sort((a, b) => b.score - a.score || a.at - b.at);

  return {
    keyOf,
    get: (key) => (Object.hasOwn(songs, key) ? songs[key] : null),
    sung(song) { const s = entry(song); s.at = now(); s.times++; trim(); save(); },
    favorite(song, on) { entry(song).favorite = !!on; save(); },
    isFavorite: (song) => !!songs[keyOf(song)]?.favorite,
    // kind: 'sung' là bài đã hát, mới nhất trước. 'favorite' là bài yêu thích, xếp theo tên.
    list(kind, query = '', limit = 300) {
      const all = Object.entries(songs).filter(([, s]) => (kind === 'favorite' ? s.favorite : s.at > 0) && matches(s, query));
      all.sort(kind === 'favorite' ? (a, b) => a[1].title.localeCompare(b[1].title, 'vi') : (a, b) => b[1].at - a[1].at);
      return all.slice(0, limit).map(view);
    },
    // ---------- Danh sách riêng ----------
    lists: () => lists.map((l) => ({ id: l.id, name: l.name, count: l.keys.length })),
    makeList(name, from = []) {
      name = text(name, 40);
      if (!name) throw new Error(tr('Bạn chưa đặt tên danh sách.'));
      if (lists.length >= MAX_LISTS) throw new Error(tr('Đã có quá nhiều danh sách.'));
      let l = lists.find((x) => fold(x.name) === fold(name)); // trùng tên thì thêm vào danh sách đang có
      if (!l) lists.push(l = { id: crypto.randomBytes(6).toString('base64url'), name, keys: [] });
      for (const s of from) { entry(s); const k = keyOf(s); if (!l.keys.includes(k) && l.keys.length < MAX_IN_LIST) l.keys.push(k); }
      save();
      return l.id;
    },
    renameList(id, name) { name = text(name, 40); if (!name) throw new Error(tr('Bạn chưa đặt tên danh sách.')); listOf(id).name = name; save(); },
    dropList(id) { lists = lists.filter((l) => l.id !== id); save(); },
    putIn(id, song, on) {
      const l = listOf(id), k = keyOf(song);
      if (on && !l.keys.includes(k)) { if (l.keys.length >= MAX_IN_LIST) throw new Error(tr('Danh sách này đã đầy.')); entry(song); l.keys.push(k); }
      if (!on) l.keys = l.keys.filter((x) => x !== k);
      save();
    },
    songsIn: (id, query = '') => listOf(id).keys.filter((k) => songs[k] && matches(songs[k], query)).map((k) => view([k, songs[k]])),
    inLists: (song) => { const k = keyOf(song); return lists.filter((l) => l.keys.includes(k)).map((l) => l.id); },
    // Độ to của bài (dB), để các bài phát to bằng nhau. Bài chưa đo thì trả về null.
    loudness: (song) => songs[keyOf(song)]?.loud ?? null,
    setLoudness(song, loud) { const s = songs[keyOf(song)]; if (s) { s.loud = loud; save(); } },

    // ---------- Điểm ----------
    // Trả về hạng của điểm vừa thêm trong buổi hát (tính từ since).
    // take: mã bản thu của lượt hát đó, để đổi tên ở bảng điểm thì bản thu đổi theo và ngược lại.
    addScore({ title, by, by2, score, level, take = null }, since = 0) {
      const s = { n: (scores.at(-1)?.n || 0) + 1, at: now(), title: text(title, 200), ...pair(by, by2), score, level, ...(take && { take }) };
      scores.push(s);
      if (scores.length > MAX_SCORES) scores.shift();
      save();
      const session = best(scores.filter((x) => x.at >= since));
      return { n: s.n, rank: session.indexOf(s) + 1, total: session.length };
    },
    // Trả về bản thu của lượt đó và tên những người hát trong lượt.
    nameScore(n, by, by2) { const s = scores.find((x) => x.n === n); if (!s) return null; Object.assign(s, pair(by, by2)); save(); return s.take ? { take: s.take, names: scores.filter((x) => x.take === s.take).flatMap((x) => [x.by, x.by2]).filter(Boolean) } : null; },
    // Bản thu của hai người thi chung một bài thì có hai điểm, mỗi người một điểm. Chỉ ghi một tên thì không biết là của ai nên để nguyên.
    nameTake(take, by, by2) {
      const own = scores.filter((x) => x.take === take), now = pair(by, by2);
      if (own.length === 1) Object.assign(own[0], now);
      else if (own.length === 2 && now.by2 && !own.some((x) => x.by2)) { own[0].by = now.by; own[1].by = now.by2; }
      else return;
      save();
    },
    rescore(n, score) { const s = scores.find((x) => x.n === n); if (s) { s.score = score; save(); } return !!s; }, // chấm lại khi bản đối chứng về muộn
    removeScore(n) { scores = scores.filter((x) => x.n !== n); save(); },
    clearScores() { const count = scores.length; scores = []; save(); return count; },
    countScores: () => scores.length,
    // Buổi hát đang diễn ra bắt đầu từ lúc nào: nghỉ hát lâu hơn gap thì lần hát sau là buổi khác. since: lúc bắt đầu buổi đã ghi.
    sessionStart(since, gap) {
      const times = [...scores.map((s) => s.at), ...Object.values(songs).map((s) => s.at)].filter((t) => t > since).sort((a, b) => a - b);
      let start = since, last = since;
      for (const t of times) { if (t - last > gap) start = t; last = t; }
      return now() - last > gap ? now() : start;
    },
    board: (since = 0, limit = 20) => best(scores.filter((x) => x.at >= since)).slice(0, limit),
    // Xếp hạng từ trước tới nay. nguoi: mỗi người một dòng, bài hát hai người thì tính cho cả hai, mate là người hát cùng. bai: mỗi bài một dòng, giữ điểm cao nhất.
    top(kind, limit = 50) {
      const groups = new Map();
      const put = (name, s) => { const k = fold(name), list = groups.get(k) || groups.set(k, []).get(k); if (list.at(-1)?.n !== s.n) list.push(s); };
      for (const s of scores) {
        if (kind !== 'nguoi') { put(s.title, { ...s, by: both(s) }); continue; }
        if (s.by) put(s.by, { ...s, mate: s.by2 });
        if (s.by2) put(s.by2, { ...s, by: s.by2, mate: s.by });
      }
      return [...groups.values()].map((all) => { const [top] = best(all); return { by: top.by, mate: top.mate || '', title: top.title, score: top.score, level: top.level, times: all.length, average: Math.round(all.reduce((a, s) => a + s.score, 0) / all.length) }; })
        .sort((a, b) => b.score - a.score || b.average - a.average || b.times - a.times).slice(0, limit);
    },
    // ---------- Sao lưu ----------
    dump: () => ({ songs, scores, lists }),
    // Gộp bản sao lưu vào những gì đang có, không làm mất gì.
    merge(data) {
      const object = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}), array = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === 'object') : []);
      for (const [k, s] of Object.entries(object(data.songs))) {
        if (!/^[A-Za-z0-9_-]{8,20}$/.test(k) || k === '__proto__' || !s || typeof s !== 'object') continue;
        const old = songs[k], n = (x) => (Number.isFinite(x) ? x : 0);
        const mine = { type: s.type === 'file' ? 'file' : 'youtube', id: /^[A-Za-z0-9_-]{11}$/.test(s.id || '') ? s.id : null, url: s.url ? String(s.url) : null, title: text(s.title, 200), channel: text(s.channel, 80), duration: n(s.duration), ...(Number.isFinite(s.loud) && { loud: s.loud }), ...old };
        songs[k] = { ...mine, at: Math.max(n(s.at), n(old?.at)), times: Math.max(n(s.times), n(old?.times)), favorite: !!(s.favorite || old?.favorite) };
      }
      const same = (s) => `${s.at} ${s.score} ${s.by} ${s.title}`, have = new Set(scores.map(same));
      for (const s of array(data.scores)) if (Number.isFinite(s.at) && Number.isFinite(s.score) && !have.has(same(s))) scores.push({ at: s.at, title: text(s.title, 200), ...pair(s.by, s.by2), score: s.score, level: s.level });
      scores = scores.sort((a, b) => a.at - b.at).slice(-MAX_SCORES).map((s, i) => ({ ...s, n: i + 1 }));
      for (const l of array(data.lists)) {
        const name = text(l.name, 40), keys = (Array.isArray(l.keys) ? l.keys : []).filter((k) => Object.hasOwn(songs, k)); if (!name) continue;
        const mine = lists.find((x) => fold(x.name) === fold(name));
        if (mine) mine.keys = [...new Set([...mine.keys, ...keys])].slice(0, MAX_IN_LIST); else if (lists.length < MAX_LISTS) lists.push({ id: crypto.randomBytes(6).toString('base64url'), name, keys: [...new Set(keys)].slice(0, MAX_IN_LIST) });
      }
      trim(); save();
    },
    names: () => [...new Set(scores.toReversed().flatMap((s) => [s.by, s.by2]).filter(Boolean))].slice(0, 30).reverse(), // ai hát gần đây nhất đứng cuối
  };
}

module.exports = { createLibrary, fold, matches, keyOf };
