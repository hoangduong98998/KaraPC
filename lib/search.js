// Tìm bài trên YouTube bằng yt-dlp, không cần khóa API của Google. Kèm gợi ý khi đang gõ.
const { alike } = require('./titles');
const { tr } = require('./lang');
const ID = /^[A-Za-z0-9_-]{11}$/;
const KEEP = 30 * 60 * 1000; // nhớ kết quả 30 phút để gõ lại không phải chờ
const KINDS = ['karaoke', 'lyrics', 'all'], PAGES = 10;

const normalize = (q) => String(q || '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 100);
// Tự thêm chữ vào câu tìm: bản karaoke để hát ngay, bản có lời để tắt giọng ca sĩ mà vẫn có chữ để hát.
const wordFor = (q, kind = 'karaoke') => (kind === 'karaoke' && !/karaoke|beat|tone (nam|nữ)/i.test(q) ? `${q} karaoke` : kind === 'lyrics' && !/lyric|có lời|karaoke/i.test(q) ? `${q} lyrics` : q);

// Bỏ livestream (không có thời lượng) và mục không phải video.
function toSongs(json) {
  return (json.entries || []).filter((e) => e && ID.test(e.id || '') && e.duration > 0)
    .map((e) => ({ id: e.id, title: String(e.title || e.id).normalize('NFC').slice(0, 200), channel: String(e.channel || e.uploader || '').slice(0, 80), duration: Math.round(e.duration), views: e.view_count > 0 ? Math.round(e.view_count) : 0 }));
}

function createSearch({ tools, now = Date.now, count = 24 }) {
  const cache = new Map();
  // Lấy most kết quả, bỏ qua from kết quả đầu. more: YouTube đưa đủ số đã xin nên chắc còn nữa.
  function ask(q, kind, from, most) {
    const full = wordFor(q, KINDS.includes(kind) ? kind : 'karaoke'), key = `${from} ${most} ${full.toLowerCase()}`, hit = cache.get(key);
    if (hit && now() - hit.at < KEEP) return hit.result;
    const result = tools.ensure()
      .then(() => tools.yt(['--flat-playlist', ...(from ? ['--playlist-start', String(from + 1)] : []), '-J', '--', `ytsearch${from + most}:${full}`]))
      .then((out) => { const json = JSON.parse(out); return { songs: toSongs(json), more: (json.entries || []).filter(Boolean).length >= most }; });
    cache.set(key, { at: now(), result });
    result.catch(() => cache.delete(key)); // lỗi thì lần sau tìm lại
    if (cache.size > 80) cache.delete(cache.keys().next().value);
    return result;
  }
  const search = async (text, kind = 'karaoke', most = count) => { const q = normalize(text); return q ? (await ask(q, kind, 0, most)).songs : []; };
  // Trang thứ n, tính từ 0. YouTube hay đưa lại vài bài của trang trước nên bỏ các bài đã hiện.
  search.page = async (text, kind = 'karaoke', n = 0) => {
    const q = normalize(text), seen = new Set(); let songs = [], more = false, page = 0;
    if (!q) return { songs, more, page };
    for (n = Math.max(0, Math.min(PAGES - 1, Math.floor(n) || 0)); page <= n; page++) {
      const part = await ask(q, kind, page * count, count);
      songs = part.songs.filter((s) => !seen.has(s.id)); more = part.more && page < PAGES - 1;
      for (const s of songs) seen.add(s.id);
      if (!part.more) break;
    }
    return { songs, more, page: Math.min(page, n) };
  };
  return search;
}

// Gợi ý bài nên hát tiếp: lấy danh sách phát tự động của YouTube cho vài bài vừa hát, trộn lại, bỏ bài đã hát và đang chờ.
// seeds: các bài làm mốc, mới nhất trước. skip: (bài) => true khi không muốn gợi ý bài đó.
function createAdvice({ tools, search, now = Date.now, keep = 12 * 60 * 60 * 1000 }) {
  const cache = new Map();
  function mix(id) {
    const hit = cache.get(id);
    if (hit && now() - hit.at < keep) return hit.result;
    const result = tools.ensure().then(() => tools.yt(['--yes-playlist', '--flat-playlist', '--playlist-end', '25', '-J', '--', `https://www.youtube.com/watch?v=${id}&list=RD${id}`])).then((out) => toSongs(JSON.parse(out)).filter((s) => s.id !== id));
    cache.set(id, { at: now(), result });
    result.catch(() => cache.delete(id));
    if (cache.size > 60) cache.delete(cache.keys().next().value);
    return result;
  }
  return async function advise(seeds, { skip = () => false, most = 12, singer = () => '' } = {}) {
    const lists = (await Promise.all(seeds.map(async (s) => {
      const list = await mix(s.id).catch(() => []), who = list.length > 3 ? '' : singer(s);
      return (who ? await search(who, 'karaoke').catch(() => []) : list).filter((x) => x.duration > 75 && x.duration < 600);
    }))), out = [], names = [];
    for (let i = 0; out.length < most && i < 25; i++) for (const list of lists) {
      const s = list[i];
      if (!s || out.length >= most || skip(s) || names.some((n) => alike(n, s.title) > 0.85)) continue;
      out.push(s); names.push(s.title);
    }
    return out;
  };
}

// Gợi ý của YouTube cho chữ đang gõ. Chữ "karaoke" và "lyrics" đã có nút chọn riêng nên bỏ khỏi gợi ý.
const trimWords = (s) => normalize(String(s).replace(/\b(karaoke|lyrics?)\b/gi, ' ').replace(/^[\s|,-]+|[\s|,-]+$/g, ''));
function createSuggest({ fetch = globalThis.fetch, most = 8 } = {}) {
  const cache = new Map();
  return async function suggest(text) {
    const q = normalize(text).toLowerCase();
    if (q.length < 2 || /[./]{1}\w+\//.test(q)) return [];
    if (cache.has(q)) return cache.get(q);
    const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=vi&gl=VN&ie=utf-8&oe=utf-8&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) throw new Error(tr`Chưa lấy được gợi ý (mã ${r.status}).`);
    const type = r.headers.get('content-type') || '', data = JSON.parse(new TextDecoder(/charset=([\w-]+)/i.exec(type)?.[1] || 'utf-8').decode(await r.arrayBuffer()));
    const list = [...new Set((data[1] || []).map((x) => trimWords(x).toLowerCase()).filter((x) => x.length > 1))].slice(0, most);
    cache.set(q, list);
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    return list;
  };
}

module.exports = { createAdvice, createSearch, createSuggest, toSongs, wordFor, normalize, KINDS };
