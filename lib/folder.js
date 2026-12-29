// Thư mục nhạc bạn chỉ định: liệt kê các bài bên trong, đọc tên bài và ca sĩ từ tên file.
const fs = require('fs');
const path = require('path');
const { matches, keyOf } = require('./library');
const { isBacking, isSinger } = require('./titles');
const { toneOf } = require('./tone');

const VIDEO = 'mp4 m4v mkv webm mov avi mpg mpeg dat vob wmv flv ts m2ts 3gp ogv'.split(' '), AUDIO = 'mp3 m4a wav flac ogg opus wma aac'.split(' ');
const KINDS = new Set([...VIDEO, ...AUDIO].map((x) => '.' + x));
const MAX_FILES = 30000, DEEP = 8, SKIP = /^(\.|\$|System Volume Information$|node_modules$|Windows$)/i;

const clean = (s) => s.replace(/_+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.,-]+|[\s.,-]+$/g, '').trim();
// "50123 - Diễm Xưa - Khánh Ly (Karaoke).mp4" ra tên bài "Diễm Xưa (Karaoke)" và ca sĩ "Khánh Ly".
function readName(file) {
  const base = clean(path.basename(file, path.extname(file)).normalize('NFC')), name = clean(base.replace(/^(?:[A-Za-z]{0,2}\d{4,7}[\s.)-]+|\d{1,3}\s*[-.)]\s*)(?=\S)/, '')) || base;
  let [title, ...more] = name.split(/\s+[-–—|]+\s+|\s*[|｜]\s*/).map(clean).filter(Boolean);
  title ||= base;
  const plain = (s) => clean(s.replace(/[([][^)\]]*[)\]]/g, ' ').replace(/karaoke|beat|lyrics?|official|video|\bhd\b/gi, ' '));
  if (more.length && !plain(title) && plain(more[0])) title = more.shift(); // "Karaoke - Diễm Xưa"
  if (more.length && isSinger(plain(title)) && !isSinger(plain(more[0]))) [title, more[0]] = [more[0], title]; // "Khánh Ly - Diễm Xưa"
  const channel = more.length ? plain(more[0]) : '';
  const tone = toneOf(name);
  if (isBacking(name) && !isBacking(title)) title += ` (Karaoke${tone ? ` tone ${tone === 'nam' ? 'nam' : 'nữ'}` : ''})`; // giữ lại dấu hiệu đây là bản không lời, và tông của bản đó
  return { title, channel };
}

// Chỉ đọc khi bạn mở thư mục hoặc mở lại mục này, không tự quét máy.
function createFolder({ onChange = () => {}, onLog = () => {} } = {}) {
  let songs = new Map(), where = '', turn = 0, busy = false, missing = false;
  async function walk(dir, deep, out) {
    let all;
    try { all = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (e) { if (!deep) throw e; return; } // thư mục con không cho đọc thì bỏ qua
    for (const e of all) {
      if (out.length >= MAX_FILES || SKIP.test(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (deep < DEEP) await walk(full, deep + 1, out); } else if (e.isFile() && KINDS.has(path.extname(e.name).toLowerCase())) out.push({ type: 'file', url: full, duration: 0, ...readName(full) });
    }
  }
  return {
    // Đọc các bài trong một thư mục, kể cả thư mục con.
    async open(dir) {
      const mine = ++turn, from = Date.now(), out = [];
      if (dir !== where) songs = new Map();
      where = dir; busy = true; missing = false; onChange();
      try { await walk(dir, 0, out); } catch { if (mine === turn) missing = true; }
      if (mine !== turn) return;
      busy = false;
      songs = new Map(out.sort((a, b) => a.title.localeCompare(b.title, 'vi')).map((s) => [keyOf(s), s]));
      onLog('mở thư mục nhạc', { songs: songs.size, missing, seconds: +((Date.now() - from) / 1000).toFixed(1) });
      onChange();
    },
    get: (key) => songs.get(key) || null,
    list(query = '', limit = 300) { const out = []; for (const [key, s] of songs) { if (!matches(s, query)) continue; out.push({ key, type: 'file', id: null, title: s.title, channel: s.channel, duration: 0 }); if (out.length >= limit) break; } return out; },
    view: () => ({ path: where, count: songs.size, busy, missing }),
  };
}
module.exports = { createFolder, readName, KINDS, VIDEO, AUDIO };
