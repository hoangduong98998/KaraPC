// Thử với bài thật trên YouTube, không mở phần mềm: đo tốc độ tách giọng, khớp bản karaoke với bản có ca sĩ, đọc màu chữ.
// Chạy: đặt ELECTRON_RUN_AS_NODE=1 rồi electron.exe test\thu-nghiem.js <toc-do|khop|mau|tat-ca>. Kết quả: ket-qua\thu-nghiem.json
const fs = require('fs'), path = require('path'), os = require('os');
const { createTools } = require('../lib/tools'), { createSearch } = require('../lib/search'), { createSplitter } = require('../lib/split'), { createPartner, inThread } = require('../lib/partner');
const { frames, RATE } = require('../lib/harmony'), { sung, duets, query } = require('../lib/titles');
const SONGS = ['diễm xưa', 'nàng thơ', 'chúng ta của hiện tại', 'duyên phận', 'vùng lá me bay', 'hoa nở không màu', 'thành phố buồn', 'gõ cửa trái tim', 'căn nhà màu tím', 'cưới nhau đi'];
const DUETS = ['gõ cửa trái tim karaoke song ca', 'căn nhà màu tím karaoke song ca', 'cưới nhau đi karaoke song ca', 'con đường xưa em đi karaoke song ca', 'đắp mộ cuộc tình karaoke song ca'], ALONE = ['diễm xưa karaoke', 'duyên phận karaoke', 'nàng thơ karaoke', 'gõ cửa trái tim karaoke tone nam'];

const what = process.argv[2] || 'tat-ca', all = what === 'tat-ca', user = path.join(process.env.KARA_APPDATA || process.env.APPDATA || path.join(os.homedir(), '.config'), 'KaraPC');
const dir = path.join(user, 'thu-nghiem'), out = path.join(__dirname, '..', 'ket-qua'), result = path.join(out, 'thu-nghiem.json'), shots = path.join(out, 'thu-nghiem');
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(shots, { recursive: true });
let r = {}; try { r = JSON.parse(fs.readFileSync(result, 'utf8')); } catch { /* lần đầu */ }
const save = () => fs.writeFileSync(result, JSON.stringify(r, null, 1)), sec = (t) => +((performance.now() - t) / 1000).toFixed(1), log = [];
const tools = createTools({ dir: user, onProgress: () => {}, onLog: () => {} }), search = createSearch({ tools });
const splitter = () => createSplitter({ dir, tools, getChoice: () => { try { return JSON.parse(fs.readFileSync(path.join(user, 'cai-dat.json'), 'utf8')).splitWith; } catch { return null; } }, onLog: (e, d) => log.push({ e, ...d }) });
async function get(id, sound, name = id) {
  const format = sound ? 'ba[ext=m4a]/ba/b[height<=480]' : 'b[height<=480][ext=mp4]/bv*[height<=480][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=480]+ba/b';
  await tools.yt(['--no-mtime', '--retries', '3', '-f', format, '--merge-output-format', 'mp4', '--ffmpeg-location', tools.ffmpeg(), '-o', path.join(dir, name + '.%(ext)s'), '--', `https://www.youtube.com/watch?v=${id}`]);
  return path.join(dir, fs.readdirSync(dir).find((f) => f.startsWith(name + '.')));
}
const brief = (s) => s && { id: s.id, title: s.title, channel: s.channel, duration: s.duration };

async function speed() {
  const s = (await search('khánh ly diễm xưa', 'lyrics')).find((x) => x.duration > 180 && x.duration < 300), file = await get(s.id, false); r.speed = { song: brief(s), cpus: os.cpus().length, runs: [] };
  for (const start of ['chưa mở mô hình', 'mở sẵn mô hình']) {
    const sp = splitter(); if (start !== 'chưa mở mô hình') { sp.warm(); await new Promise((ok) => setTimeout(ok, 15000)); }
    for (const lap of [1, 2]) { // lần hai dùng lại tiến trình đang mở
      const t = performance.now(); let first = 0, error;
      try { await sp.get(`thu${lap}${r.speed.runs.length}`, file, { from: 60, onStart: () => { first = sec(t); } }); } catch (e) { error = e.message; }
      r.speed.runs.push({ start, lap, ...log.at(-1), firstHeard: first, total: sec(t), error }); save();
    }
    sp.stopAll();
  }
}
async function match() {
  const { align } = await import('../lib/align.mjs'), kept = []; r.match = { songs: [], cross: [] };
  for (const name of SONGS) {
    const row = { name }; r.match.songs.push(row);
    try {
      let t = performance.now(); const here = (await search(name, 'karaoke')).find((x) => x.duration > 120 && x.duration < 480 && /karaoke/i.test(x.title)); row.here = brief(here); row.query = query(here.title);
      const list = sung(here, await search(row.query, 'lyrics', 12)); row.found = list.length; row.search = sec(t); t = performance.now();
      const a = await frames(await tools.pcm(await get(here.id, true, 'k-' + here.id), RATE)); kept.push({ name, a }); row.tried = [];
      const got = await Promise.all(list.slice(0, 3).map(async (s) => { try { return { s, file: await get(s.id, true, 'c-' + s.id) }; } catch (e) { return { s, error: e.message.slice(0, 100) }; } })); row.download = sec(t);
      for (const { s, file, error } of got) { if (error) { row.tried.push({ ...brief(s), error }); continue; } const b = await frames(await tools.pcm(file, RATE)), at = performance.now(), m = align(a, b); kept.at(-1).b ??= b; row.tried.push({ ...brief(s), shift: m.shift, like: m.like, margin: m.margin, cover: m.cover, pieces: m.pieces.map((p) => [Math.round(p.from), Math.round(p.to), Math.round(p.pts[0][1])]).slice(0, 12), ms: Math.round(performance.now() - at) }); }
    } catch (e) { row.error = e.message; }
    save(); console.log(JSON.stringify(row));
  }
  // Ghép cố ý sai bài, để biết ngưỡng.
  for (const x of kept) for (const y of kept) if (x !== y && y.b) { const m = align(x.a, y.b); r.match.cross.push([x.name, y.name, m.like, m.margin, m.cover]); }
  save();
}
async function colors() {
  r.colors = [];
  for (const [text, duet] of [...DUETS.map((x) => [x, true]), ...ALONE.map((x) => [x, false])]) {
    const list = (await search(text, 'all')).filter((x) => x.duration > 120 && x.duration < 480 && /karaoke/i.test(x.title));
    for (const s of (duet ? duets({ id: '', title: text, duration: 0 }, list).slice(0, 3) : list.slice(0, 1))) {
      const row = { text, duet, ...brief(s) }; r.colors.push(row);
      try {
        let t = performance.now(); const file = await get(s.id, false, 'v-' + s.id); row.download = sec(t); t = performance.now();
        const x = await inThread('lines', { ffmpeg: tools.ffmpeg(), file }); row.seconds = sec(t); row.kind = x.kind; row.sure = x.sure; row.colors = x.colors; row.count = x.all.length;
        row.lines = x.all.slice(0, 40).map((l) => [l.from, l.to, Math.round(l.y), Math.round(l.x0), Math.round(l.x1), l.old?.map(Math.round), l.now?.map(Math.round), l.n]); row.who = x.lines.map((l) => l.who).join('');
        for (const p of [0.3, 0.5, 0.7]) await tools.runFfmpeg(['-ss', String(Math.round(s.duration * p)), '-i', file, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '6', path.join(shots, `${s.id}-${p * 10}.jpg`)]);
      } catch (e) { row.error = e.message; }
      save(); console.log(JSON.stringify({ ...row, lines: undefined }));
    }
  }
}
async function whole() {
  const sp = splitter(), notes = []; r.whole = notes;
  const partner = createPartner({ dir, tools, search, splitter: sp, rate: RATE, onLog: (e, d) => log.push({ e, ...d }) });
  for (const name of ['nàng thơ', 'duyên phận']) {
    const s = (await search(name, 'karaoke')).find((x) => x.duration > 120 && x.duration < 480 && /karaoke/i.test(x.title)), row = { ...brief(s) }; notes.push(row);
    for (const kind of ['not', 'loi']) { const t = performance.now(); try { const x = await partner.get(kind, s.id, { ...s, type: 'youtube' }, async () => fs.readdirSync(dir).filter((f) => f.startsWith(`w-${s.id}.`)).map((f) => path.join(dir, f))[0] || get(s.id, false, 'w-' + s.id)); row[kind] = { seconds: sec(t), found: x.found, how: x.how, from: x.from, notes: x.notes?.length, sample: x.notes?.slice(0, 5), lines: x.lines?.length }; } catch (e) { row[kind] = { error: e.message }; } row.log = log.slice(-3); save(); }
  }
  sp.stopAll();
}
(async () => {
  await tools.ensure(); r.at = new Date().toISOString();
  for (const [name, f] of [['toc-do', speed], ['khop', match], ['mau', colors], ['ca-hai', whole]]) if (all || what === name) { const t = performance.now(); try { await f(); } catch (e) { (r.errors ??= []).push({ name, message: e.stack }); } (r.time ??= {})[name] = sec(t); save(); console.log(name, sec(t), 'giây'); }
  fs.rmSync(dir, { recursive: true, force: true }); r.done = new Date().toISOString(); save(); process.exit(0);
})();
