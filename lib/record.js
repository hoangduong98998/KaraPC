// Cất bản thu: mỗi bản một file mẫu thô (giọng, nhạc trái, nhạc phải) trong thư mục tạm, tự xóa sau 24 giờ.
// Khi người dùng bấm Lưu thì trộn thành file M4A trong thư mục Nhạc.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { openStore } = require('./store');
const { tr } = require('./lang');
const { pair, both } = require('./people');
const HOURS_24 = 24 * 60 * 60 * 1000, SHORTEST = 15, FRAME = 6; // 6 byte mỗi mẫu của ba kênh
const clean = (s) => String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/^(.{0,80})(\s.*)?$/, '$1').slice(0, 80).trim().replace(/\.+$/, '');
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(+v) ? +v : a));
const two = (n) => String(n).padStart(2, '0');

function createRecordings({ dir, folder, tools, now = Date.now, onChange = () => {}, onLog = () => {} }) {
  const home = path.join(dir, 'ban-thu-tam'), file = (id) => path.join(home, `${id}.pcm`), indexFile = path.join(home, 'danh-sach.json'), shared = new Map();
  fs.mkdirSync(home, { recursive: true });
  let open = null; const closing = new Map(), book = openStore(indexFile), index = book.value || {};
  const save = () => { book.save(index); onChange(); };

  // Giọng và nhạc to chừng nào, để đặt sẵn mức trộn hợp lý.
  function measure(id) {
    const size = fs.statSync(file(id)).size, fd = fs.openSync(file(id), 'r'), block = Buffer.alloc(FRAME * 4800), voice = [], music = [];
    for (let at = 0; at + block.length <= size; at += block.length * 4) {
      fs.readSync(fd, block, 0, block.length, at);
      const x = new Int16Array(block.buffer, block.byteOffset, block.length >> 1); let v = 0, m = 0;
      for (let i = 0; i < x.length; i += 3) { v += x[i] ** 2; m += (x[i + 1] ** 2 + x[i + 2] ** 2) / 2; }
      voice.push(Math.sqrt(v / (x.length / 3)) / 32768); music.push(Math.sqrt(m / (x.length / 3)) / 32768);
    }
    fs.closeSync(fd);
    const at = (list, q) => list.sort((a, b) => a - b)[Math.floor((list.length - 1) * q)] || 0, v = at(voice, 0.85), m = at(music, 0.7);
    return { gain: +(v > 0.002 ? clamp((m > 0.01 ? m * 1.25 : 0.12) / v, 0.2, 12) : 1).toFixed(2), silent: v <= 0.002 };
  }
  function remove(id) { if (!index[id]) return; try { fs.rmSync(file(id), { force: true }); } catch { return; } delete index[id]; save(); }

  return {
    folder,
    begin({ title, by, by2, rate }) {
      this.end();
      const id = crypto.randomBytes(6).toString('hex');
      open = { id, title, ...pair(by, by2, 60), rate: clamp(rate, 8000, 96000), at: now(), bytes: 0, stream: fs.createWriteStream(file(id)) };
      open.stream.on('error', (e) => onLog('không ghi được bản thu', { message: e.message }));
      return id;
    },
    chunk(id, data) { if (open?.id === id && data?.byteLength && data.byteLength % FRAME === 0) { open.bytes += data.byteLength; open.stream.write(Buffer.from(data)); } },
    active: () => open?.id || null,
    // id: bản thu của lượt hát đó, bỏ trống là bản đang thu.
    score(points, id = open?.id) { if (open && open.id === id) open.score = points; else if (index[id]) { index[id].score = points; save(); } },
    end(id = open?.id) {
      if (!open || open.id !== id) return;
      const { stream, bytes, ...r } = open;
      open = null;
      closing.set(r.id, r);
      r.seconds = Math.round(bytes / FRAME / r.rate);
      stream.end(() => {
        closing.delete(r.id);
        if (r.seconds < SHORTEST) { fs.rm(file(r.id), { force: true }, () => {}); return; }
        try { Object.assign(r, measure(r.id)); } catch { r.gain = 1; }
        index[r.id] = r;
        onLog('thu âm xong', { id: r.id, seconds: r.seconds, gain: r.gain, silent: r.silent });
        save();
      });
    },
    list: () => Object.values(index).sort((a, b) => b.at - a.at).map((r) => { const d = new Date(r.at); return { id: r.id, title: r.title, by: r.by, by2: r.by2 || '', rate: r.rate, seconds: r.seconds, score: r.score ?? null, saved: r.saved && !r.renamed ? path.basename(r.saved) : '', renamed: !!r.renamed, time: `${two(d.getHours())}:${two(d.getMinutes())}` }; }),
    open: (id) => (index[id] ? { file: file(id), gain: index[id].gain } : null),
    remove,
    // Đổi tên người hát. File đã lưu mang tên cũ, lưu lại thì file mới thay file đó.
    name(id, by, by2) {
      const r = open?.id === id ? open : closing.get(id) || index[id], now = pair(by, by2, 60);
      if (!r || ((r.by || '') === now.by && (r.by2 || '') === now.by2)) return;
      Object.assign(r, now); if (index[id]) { r.renamed = !!r.saved; save(); }
    },
    // lag: giọng tới micro trễ hơn nhạc bao nhiêu giây, trộn thì kéo giọng về đúng chỗ.
    async mix(id, { voice = 1, music = 1, lag = 0 } = {}) {
      const r = index[id];
      if (!r) throw new Error(tr('Không còn bản thu này.'));
      fs.mkdirSync(folder, { recursive: true });
      const d = new Date(r.at), name = `${[clean(r.title) || tr('Bản thu'), clean(both(r))].filter(Boolean).join(' - ')} ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}h${two(d.getMinutes())}.m4a`, to = path.join(folder, name), late = clamp(lag, -1, 1);
      const shift = late >= 0 ? `atrim=start=${late.toFixed(3)},asetpts=PTS-STARTPTS` : `adelay=${Math.round(-late * 1000)}`;
      const graph = `[0:a]asplit[a][b];[a]pan=mono|c0=c0,${shift},highpass=f=80,acompressor=threshold=0.1:ratio=2.5:attack=8:release=160,volume=${(clamp(voice, 0, 3) * r.gain).toFixed(3)},pan=stereo|c0=c0|c1=c0[v];[b]pan=stereo|c0=c1|c1=c2,volume=${clamp(music, 0, 2).toFixed(3)}[m];[v][m]amix=inputs=2:normalize=0:duration=longest,alimiter=limit=0.94:level=0[x]`;
      await tools.runFfmpeg(['-f', 's16le', '-ar', String(r.rate), '-ac', '3', '-i', file(id), '-filter_complex', graph, '-map', '[x]', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-metadata', `title=${clean(r.title)}`, ...(r.by ? ['-metadata', `artist=${clean(both(r))}`] : []), '-movflags', '+faststart', to]);
      if (r.renamed && r.saved !== to) try { fs.rmSync(r.saved, { force: true }); } catch { /* file đang mở thì để đó */ }
      r.saved = to; delete r.renamed;
      save();
      let code = [...shared].find(([, f]) => f === to)?.[0];
      if (!code) { code = crypto.randomBytes(16).toString('base64url'); shared.set(code, to); }
      return { name, code };
    },
    shared: (code) => shared.get(code) || null,
    sweep() { for (const r of Object.values(index)) if (now() - r.at >= HOURS_24) remove(r.id); for (const f of fs.readdirSync(home)) if (f.endsWith('.pcm') && !index[f.slice(0, -4)] && open?.id !== f.slice(0, -4) && !closing.has(f.slice(0, -4))) { try { if (now() - fs.statSync(path.join(home, f)).mtimeMs >= HOURS_24) fs.rmSync(path.join(home, f), { force: true }); } catch { /* lần sau */ } } },
  };
}
module.exports = { createRecordings };
