// Đọc tên video: bài gì, bản karaoke hay bản có ca sĩ, bản song ca hay một giọng. Dùng để tự tìm bản khác của cùng một bài.
const { fold } = require('./library');
// \b của JavaScript không hiểu chữ có dấu, nên tự ghép ranh giới từ.
const word = (list, flags = 'giu') => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, flags);
const NOISE = [
  word('karaoke|kara|instrumental|lyrics?|official|music|video|audio|visualizer|m/?v|hd|full|4k|8d|remaster(?:ed)?|vietsub|engsub|live|liveshow|cover|remix|ver(?:sion)?|album|playlist'),
  word('beat(?: (?:chuẩn|gốc|phối|mới|hay|nam|nữ|có bè|không bè))*'), word('ton[eg]? (?:nam|nữ|gốc|thấp|cao|trầm|trung)(?: [a-g][#b]?m?)?|tone'),
  word('nhạc (?:sống|nền|beat|chuẩn)|chất lượng (?:cao|hd)|(?:âm thanh|hình ảnh) (?:chuẩn|đẹp)|phối (?:mới|chuẩn|hay|lại)|dễ hát(?: nhất)?|cực hay|hay nhất|siêu hay|không lời|có lời|lời bài hát|song ca|nam nữ|bản (?:gốc|chuẩn|đẹp|mới)|mới nhất|hoà âm|hòa âm|(?:19|20)\\d\\d'),
];
const tidy = (s) => s.replace(/[“”"'`]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.,:;&+*#~-]+|[\s.,:;&+*#~-]+$/g, '').trim();
// Các phần có nghĩa của tên video, thường là tên bài và tên ca sĩ.
function parts(title) {
  const text = String(title || '').normalize('NFC').replace(/[([{【「]([^)\]}】」]*)[)\]}】」]/g, ' | $1 | ');
  return text.split(/\s*[|/\\•★✪►]+\s*|\s+[-–—~]+\s+|\s*:\s+/).map((p) => tidy(NOISE.reduce((s, re) => s.replace(re, ' '), p))).filter((p) => fold(p).replace(/[^a-z]/g, '').length > 1 && !/^\d+$/.test(p));
}
const query = (title) => { const p = parts(title); let q = p[0] || tidy(String(title)); if (p[1] && q.length + p[1].length < 60) q += ' ' + p[1]; return q; };
const words = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
// Tên ca sĩ hay gặp, để không nhầm hai bài khác nhau của cùng một người. Chỉ ghi tên từ hai chữ trở lên và không trùng tên bài hát.
const KNOWN = 'Sơn Tùng M-TP, Sơn Tùng MTP, Sơn Tùng, Mỹ Tâm, Quang Lê, Lệ Quyên, Đan Trường, Hồ Ngọc Hà, Đàm Vĩnh Hưng, Như Quỳnh, Noo Phước Thịnh, Bích Phương, Khánh Ly, Tuấn Vũ, Phan Mạnh Quỳnh, Hương Lan, Chế Linh, Giao Linh, Phi Nhung, Mạnh Quỳnh, Cẩm Ly, Quốc Đại, Lam Trường, Hồng Nhung, Thu Phương, Mỹ Linh, Trần Thu Hà, Bằng Kiều, Tuấn Hưng, Đức Phúc, Hòa Minzy, Trúc Nhân, Đông Nhi, Ông Cao Thắng, Bảo Thy, Minh Hằng, Khởi My, Miu Lê, Hương Tràm, Soobin Hoàng Sơn, Vũ Cát Tường, Hà Anh Tuấn, Bùi Anh Tuấn, Hiền Hồ, Quân A.P, Hoài Lâm, Hoàng Dũng, Hoàng Thùy Linh, Văn Mai Hương, Jack J97, K-ICM, Lương Bích Hữu, Khắc Việt, Châu Khải Phong, Lâm Chấn Khang, Khánh Phương, Ưng Hoàng Phúc, Phạm Quỳnh Anh, Thủy Tiên, Dương Hồng Loan, Dương Ngọc Thái, Lưu Ánh Loan, Tố My, Quỳnh Trang, Thiên Quang, Hoàng Oanh, Thanh Tuyền, Duy Khánh, Trường Vũ, Đặng Lệ Quân, Tuấn Ngọc, Ý Lan, Thái Châu, Phương Dung, Trọng Tấn, Đăng Dương, Tùng Dương, Uyên Linh, Lân Nhã, Đinh Tùng Huy, Trịnh Thăng Bình, Đạt G, Mr Siro, Justa Tee, Phương Ly, Kay Trần, Lê Bảo Bình, Nguyễn Đình Vũ, Hồ Quang Hiếu, Trịnh Đình Quang, Hồ Quỳnh Hương, Quang Dũng, Đoan Trang, Quang Hà, Akira Phan, Lý Hải, Ngô Kiến Huy, Chi Pu, Lyly Trần, Hương Ly, Orange Khói, Mỹ Anh, Trịnh Công Sơn'
  .split(', ').map(words);
const CHANNEL = new Set('official music channel entertainment tv media records record topic karaoke lyrics lyric vevo production studio audio video kenh nhac hd fan'.split(' '));
const nameOf = (channel) => { const w = words(channel).filter((x) => !CHANNEL.has(x)); return w.length > 1 && w.length < 5 ? [w] : []; };
// Bỏ tên người khỏi một phần của tên video. Trả về phần còn lại và những tên đã bỏ.
function strip(w, names) {
  let text = ` ${w.join(' ')} `; const out = [];
  for (const n of names) { const name = ` ${n.join(' ')} `; if (text.includes(name)) { text = text.replace(name, ' '); out.push(name.trim()); } }
  return { rest: text.trim().split(' ').filter(Boolean), out };
}
// Hai cụm từ giống nhau bao nhiêu, từ 0 tới 1.
function match(p, q) {
  const [s, l] = p.length <= q.length ? [p, q] : [q, p], size = s.length / l.length;
  if (` ${l.join(' ')} `.includes(` ${s.join(' ')} `)) return size === 1 ? (s.length > 1 ? 1 : 0.8) : s.length > 1 ? 0.9 * (0.7 + 0.3 * size) : 0.4;
  const both = (2 * s.filter((x) => l.includes(x)).length) / (s.length + l.length);
  return both === 1 ? 0.85 : both * both * 0.8;
}
// Hai tên có phải cùng một bài không. value: từ 0 tới 1,1. part: phần nào của tên a trùng.
// sure: false khi chỉ trùng một phần và hai bên còn phần khác nhau, không biết phần trùng là tên bài hay tên người.
function compare(a, b, names = []) {
  const all = [...names, ...KNOWN].sort((x, y) => y.length - x.length), read = (t) => { const list = parts(t).slice(0, 4).map(words).filter((w) => w.length), cut = list.map((w) => strip(w, all)), rest = cut.map((x) => x.rest).filter((w) => w.length); return { list: rest.length ? rest : list, who: cut.flatMap((x) => x.out) }; };
  const A = read(a), B = read(b); let best = { value: 0, part: 0, p: [], q: [] };
  A.list.forEach((p, part) => { for (const q of B.list) { const value = match(p, q) + Math.min(p.length, q.length) / 1000; if (value > best.value) best = { value, part, p, q }; } });
  // Phần chỉ có một chữ thường là tông nhạc ("Bm"). Nhưng tên chỉ gồm hai phần thì đó có thể là tên bài ("Nợ").
  const real = (w, mine) => w.length > 1 || (mine.length === 2 && !/^([a-g][b#]?m?|\d+)$/.test(w[0]));
  const left = (mine, other, used, pair) => mine.some((w) => (w === used ? w.length - pair.length > 1 : real(w, mine) && !other.some((x) => match(w, x) >= 0.5)));
  const sure = !(left(A.list, B.list, best.p, best.q) && left(B.list, A.list, best.q, best.p));
  return { value: best.value * (sure ? 1 : 0.65) + (best.value > 0.5 && A.who.some((x) => B.who.includes(x)) ? 0.1 : 0), part: best.part, sure };
}
const alike = (a, b, names) => compare(a, b, names).value;

const BACKING = word('karaoke|beat|instrumental|nhạc nền|nhac nen|không lời|khong loi|ton[eg]? (?:nam|nữ|nu)', 'iu'), DUET = word('song ca|duet|nam[ ,&+-]*nữ|feat|ft', 'iu');
const isBacking = (title) => BACKING.test(title), isDuet = (title) => DUET.test(title);
const near = (a, b) => (a > 0 && b > 0 ? Math.abs(Math.log(a / b)) : 0.15);
const fame = (s) => Math.min(0.5, Math.log10((s.views || 0) + 1) / 16);
function pick(song, list, ok, value) {
  const names = [song, ...list].flatMap((s) => nameOf(s.channel || ''));
  const all = list.filter((s) => s.id !== song.id && s.duration > 75 && s.duration < 540 && near(s.duration, song.duration) < 0.5 && ok(s)).map((s) => ({ s, like: compare(song.title, s.title, names) })).filter((x) => x.like.value > 0.5)
    .map(({ s, like }) => ({ like, s: { ...s, value: like.value * 3 - near(s.duration, song.duration) * 2 + fame(s) + value(s) } })).sort((a, b) => b.s.value - a.s.value);
  // Chưa rõ phần trùng là tên bài hay tên người thì xen kẽ hai cách hiểu, để không dồn hết lượt tải vào cách hiểu sai.
  const count = {}, turn = new Map(all.filter((x) => !x.like.sure).map((x) => [x, count[x.like.part] = (count[x.like.part] ?? -1) + 1]));
  return [...all.filter((x) => x.like.sure), ...[...turn.keys()].sort((a, b) => turn.get(a) - turn.get(b) || b.s.value - a.s.value)].map((x) => x.s);
}
// Bản có ca sĩ hát, để lấy giai điệu mẫu.
const sung = (song, list) => pick(song, list, (s) => !isBacking(s.title), (s) => (/lyric|official|audio|chính thức/i.test(s.title) ? 0.3 : 0) - (/live|remix|cover|mashup|liên khúc|speed|slowed|lofi/i.test(s.title) ? 0.8 : 0) - (isDuet(s.title) !== isDuet(song.title) ? 0.2 : 0));
// Bản karaoke song ca, để biết câu nào của ai.
const duets = (song, list) => pick(song, list, (s) => /karaoke/i.test(s.title) && isDuet(s.title), (s) => (/nam[ ,&+-]*nữ|song ca/i.test(s.title) ? 0.3 : 0));
// Cả cụm chữ này là tên một ca sĩ quen thuộc.
const isSinger = (s) => { const w = words(s).join(' '); return KNOWN.some((n) => n.join(' ') === w); };
module.exports = { isSinger, parts, query, alike, isBacking, isDuet, sung, duets };
