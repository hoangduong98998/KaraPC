// Dò mức khớp giữa bản karaoke và bản có ca sĩ, chỉ dùng khi phát triển. Bước lay: tải tiếng, giữ lại phần nốt nhạc. Bước do: xem phần mềm nhận đúng được bao nhiêu bài.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { fork } from 'node:child_process'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
import { align, follow, moveNotes } from '../lib/align.mjs';
const require = createRequire(import.meta.url), here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '..', 'ket-qua'), data = path.join(out, 'dac-trung');
const { frames, RATE } = require('../lib/harmony'), what = process.argv[2];
const songs = JSON.parse(fs.readFileSync(path.join(out, 'thu-nghiem.json'), 'utf8')).match.songs.filter((s) => s.tried?.length);
if (what === 'lay') {
  const { createTools } = require('../lib/tools'), user = path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'KaraPC-ban-thu'), tools = createTools({ dir: user, onProgress() {}, onLog() {} }), tmp = path.join(user, 'thu-nghiem');
  await tools.ensure(); fs.mkdirSync(tmp, { recursive: true }); fs.mkdirSync(data, { recursive: true });
  const ids = [...new Set(songs.flatMap((s) => [s.here.id, ...s.tried.filter((x) => !x.error).map((x) => x.id)]))].filter((id) => !fs.existsSync(path.join(data, id + '.json')));
  const one = async () => { for (let id; (id = ids.shift());) try {
    await tools.yt(['--no-mtime', '--retries', '3', '-f', 'ba[ext=m4a]/ba', '--ffmpeg-location', tools.ffmpeg(), '-o', path.join(tmp, id + '.%(ext)s'), '--', `https://www.youtube.com/watch?v=${id}`]);
    const file = path.join(tmp, fs.readdirSync(tmp).find((f) => f.startsWith(id + '.'))), f = await frames(await tools.pcm(file, RATE)); fs.rmSync(file, { force: true });
    f.chroma = f.chroma.map((c) => c.map((x) => +x.toFixed(2))); fs.writeFileSync(path.join(data, id + '.json'), JSON.stringify(f)); console.log('đã lấy', id, f.chroma.length);
  } catch (e) { console.log('lỗi', id, e.message.slice(0, 200)); } };
  await Promise.all([one(), one(), one(), one()]); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0);
}
// Bước do: chạy đúng cách phần mềm làm trên các bài đó. Bản khớp đúng thì ca sĩ hát trùng lúc chữ được tô, và các bản khớp đúng thì hát cùng một giai điệu với nhau.
// Mỗi bài còn được ghép với bản của các bài khác để xem có nhận nhầm không.
if (what === 'do') {
  const line = songs.map((_, i) => i), rows = [];
  const next = () => { if (!line.length) return; const i = line.shift(), c = fork(fileURLToPath(import.meta.url), ['mot', String(i)]); c.on('message', (m) => { rows[i] = m; }); c.on('exit', () => next()); };
  process.on('exit', () => { const all = rows.filter(Boolean), sum = (k) => all.reduce((s, r) => s + r[k], 0), text = [...all.map((r) => r.text), `dùng được ${sum('ok')}/${all.length} bài, nhận nhầm ${sum('mixed')}/${sum('pairs')} cặp sai bài, mức trùng cao nhất khi sai bài ${Math.max(...all.map((r) => r.top))}`].join('\n'); fs.writeFileSync(path.join(out, 'do-khop-3.txt'), text); console.log(text); });
  for (let i = 0; i < 5; i++) next();
} else if (what === 'mot') {
  const { lyrics } = await import('../lib/lyric-lines.mjs'), { sameSong, right, CLEAR, WORDS } = require('../lib/partner'), s = songs[+process.argv[3]];
  const read = (name) => { try { return JSON.parse(fs.readFileSync(path.join(data, name + '.json'), 'utf8')); } catch { return null; } }, here = read(s.here.id), words = lyrics(read('dong-' + s.here.id) ?? []), enough = words.length >= WORDS;
  // Giai điệu mỗi 0,1 giây, và tỉ lệ hai giai điệu cùng nốt (không kể quãng tám). by: lệch đi để biết mức trùng ngẫu nhiên.
  const melody = (notes) => { const v = []; for (const [t, long, m] of notes) for (let i = Math.round(t * 10); i < (t + long) * 10; i++) v[i] = m; return v; };
  const same = (x, y, by = 0) => { let n = 0, ok = 0; x.forEach((m, i) => { const k = y[i + by]; if (k === undefined) return; n++; if (Math.abs(((((m - k) % 12) + 18) % 12) - 6) < 0.8) ok++; }); return n > 100 ? Math.round((100 * ok) / n) : null; };
  const one = (id) => { const there = read(id), notes = read('not-' + id); if (!there || !notes) return null; const first = align(here, there), t = Date.now(), m = enough ? follow(here, there, words, notes) : first; return { first, m, ms: Date.now() - t, good: sameSong(first) && right(m), moved: moveNotes(notes, m) }; };
  const got = s.tried.map((x) => one(x.id)), pairs = []; got.forEach((a, i) => got.forEach((b, j) => { if (i < j && a && b) { const x = melody(a.moved), y = melody(b.moved); pairs.push(`${i + 1}${j + 1}:${same(x, y)}/${same(x, y, 200)}`); } }));
  const other = songs.flatMap((t) => (t === s ? [] : t.tried.slice(0, 2))).map((x) => one(x.id)).filter(Boolean);
  process.send({ ok: got.some((g) => g?.good) ? 1 : 0, mixed: other.filter((g) => g.good).length, pairs: other.length, top: Math.max(-1, ...other.map((g) => g.m.right ?? -1)), text: `${s.name} (${words.length} câu): ${got.map((g) => (g ? `[${g.good ? 'NHẬN' : 'bỏ'} trùng chữ ${g.m.right ?? '-'} giống ${g.first.like} hơn tông khác ${g.first.margin} ${g.ms}ms]` : '[thiếu]')).join(' ')} cùng giai điệu ${pairs.join(' ')}; sai bài hơn tông khác nhiều nhất ${Math.max(...other.map((g) => g.first.margin))}` }, () => process.exit(0));
}
