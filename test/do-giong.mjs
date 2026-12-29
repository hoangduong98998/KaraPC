// Lấy sẵn nốt ca sĩ hát và các câu chữ của những bài trong do-khop, để dò mức khớp. Chỉ dùng khi phát triển.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'ket-qua'), data = path.join(out, 'dac-trung'), user = path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'KaraPC-ban-thu'), tmp = path.join(user, 'thu-nghiem');
const { createTools } = require('../lib/tools'), { createSplitter } = require('../lib/split'), { inThread } = require('../lib/partner');
const songs = JSON.parse(fs.readFileSync(path.join(out, 'thu-nghiem.json'), 'utf8')).match.songs.filter((s) => s.tried?.length), tools = createTools({ dir: user, onProgress() {}, onLog() {} });
await tools.ensure(); fs.mkdirSync(tmp, { recursive: true }); fs.mkdirSync(data, { recursive: true });
const splitter = createSplitter({ dir: tmp, tools, getChoice: () => { try { return JSON.parse(fs.readFileSync(path.join(user, 'cai-dat.json'), 'utf8')).splitWith; } catch { return null; } }, onLog() {} });
const at = (name) => path.join(data, name + '.json'), get = async (id, format) => { await tools.yt(['--no-mtime', '--retries', '3', '-f', format, '--merge-output-format', 'mp4', '--ffmpeg-location', tools.ffmpeg(), '-o', path.join(tmp, id + '.%(ext)s'), '--', `https://www.youtube.com/watch?v=${id}`]); return path.join(tmp, fs.readdirSync(tmp).find((f) => f.startsWith(id + '.'))); };
const try_ = async (name, f) => { if (fs.existsSync(at(name))) return; const t = Date.now(); try { fs.writeFileSync(at(name), JSON.stringify(await f())); console.log(name, (Date.now() - t) / 1000); } catch (e) { console.log('lỗi', name, e.message.slice(0, 200)); } };
await Promise.all([
  (async () => { for (const s of songs) await try_('dong-' + s.here.id, async () => { const f = await get(s.here.id, 'bv*[height<=480][vcodec^=avc1]/bv*[height<=480]/b'), x = await inThread('lines', { ffmpeg: tools.ffmpeg(), file: f }); fs.rmSync(f, { force: true }); return x.all; }); })(),
  (async () => { for (const s of songs) for (const c of s.tried.filter((x) => !x.error)) await try_('not-' + c.id, async () => { const f = await get(c.id, 'ba[ext=m4a]/ba'), x = await splitter.notes(c.id, f); fs.rmSync(f, { force: true }); return x; }); })(),
]);
splitter.stopAll(); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0);
