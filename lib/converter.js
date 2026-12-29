// File trên máy mà trình phát không đọc được (AVI, MPG, DAT, VOB, WMV...) thì đổi sang MP4 trước khi hát. Bản đã đổi được giữ như bài đã tải, xem shelf.js.
const fs = require('fs');
const path = require('path');
const { tr } = require('./lang');

const BOX = new Set(['.mp4', '.m4v', '.mov', '.mkv', '.webm', '.mp3', '.m4a', '.aac', '.ogg', '.ogv', '.opus', '.wav', '.flac']);
const PICTURE = new Set(['h264', 'vp8', 'vp9', 'av1']), SOUND = new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac', 'pcm_s16le', 'pcm_s24le', 'pcm_f32le']);
const plainPicture = (i) => !i.vcodec || (PICTURE.has(i.vcodec) && (i.vcodec !== 'h264' || /^yuvj?420p$/.test(i.pixels)));
// Trình phát của Electron đọc thẳng được file này không.
const playable = (file, info) => BOX.has(path.extname(file).toLowerCase()) && plainPicture(info) && (!info.acodec || SOUND.has(info.acodec));

function createConverter({ dir, tools, now = Date.now, onProgress = () => {}, onLog = () => {} }) {
  const out = path.join(dir, 'chuyen-doi'), jobs = new Map(), known = new Map();
  fs.mkdirSync(out, { recursive: true });
  const at = (key, tail = 'mp4') => path.join(out, `${key}.${tail}`);
  for (const f of fs.readdirSync(out)) if (f.includes('.tam.')) { try { fs.rmSync(path.join(out, f), { force: true }); } catch { /* lần sau dọn tiếp */ } }
  // Bản đã đổi còn dùng được khi file gốc không bị thay sau đó.
  function cached(key, file) { try { return fs.statSync(at(key, 'nguon')).size >= 0 && fs.readFileSync(at(key, 'nguon'), 'utf8') === stamp(file) && fs.existsSync(at(key)) ? at(key) : null; } catch { return null; } }
  const stamp = (file) => { const s = fs.statSync(file); return `${s.size} ${Math.round(s.mtimeMs)}`; };

  async function make(job, file, info) {
    const { key } = job, tmp = at(key, 'tam.mp4'), signal = job.abort.signal, from = now();
    const onTime = (t) => { const p = info.duration ? Math.min(99, Math.round((t / info.duration) * 100)) : 0; if (p !== job.percent) { job.percent = p; onProgress(); } };
    const sound = info.acodec === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k', '-ac', '2'];
    const run = (picture) => tools.convert(['-fflags', '+genpts', '-i', file, '-map', '0:v:0?', '-map', '0:a:0?', '-sn', '-dn', ...picture, ...sound, '-max_muxing_queue_size', '4096', '-movflags', '+faststart', tmp], { signal, onTime });
    const redraw = ['-vf', "yadif=deint=interlaced,scale='trunc(min(1920,iw*sar)/2)*2':'trunc(ih/2)*2',setsar=1", '-pix_fmt', 'yuv420p'];
    // Hình đã đúng kiểu thì chép nguyên. Không thì vẽ lại, bằng card đồ họa nếu được.
    const ways = [...(info.vcodec === 'h264' && plainPicture(info) ? [['-c:v', 'copy']] : []), [...redraw, '-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '23'], [...redraw, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21']];
    try {
      for (const [i, way] of ways.entries()) { try { await run(way); break; } catch (e) { if (signal.aborted || i === ways.length - 1) throw e; } }
      for (let i = 0; ; i++) { try { fs.renameSync(tmp, at(key)); break; } catch (e) { if (i >= 20) throw e; await new Promise((r) => setTimeout(r, 250)); } }
      fs.writeFileSync(at(key, 'nguon'), stamp(file));
      onLog('đổi file sang MP4', { key, kind: path.extname(file), vcodec: info.vcodec, seconds: +((now() - from) / 1000).toFixed(1) });
      return at(key);
    } catch (e) { fs.rmSync(tmp, { force: true }); onLog('không đổi được file', { key, message: e.message.slice(0, 300) }); throw signal.aborted ? new Error(tr('Đã hủy chuyển đổi.')) : new Error(tr('Không đọc được file này, có thể file bị hỏng.')); }
  }
  return {
    // Trả về file để phát: chính nó nếu đọc thẳng được, hoặc bản đã đổi. force: đọc thẳng vừa bị lỗi nên phải đổi. onWait: gọi khi phải chờ đổi.
    async open(key, file, { force = false, onWait = () => {} } = {}) {
      const hit = cached(key, file); if (hit) return hit;
      if (!fs.existsSync(file)) throw new Error(tr('File của bài này không còn trên máy.'));
      if (!jobs.has(key)) {
        if (!force && !tools.ffmpeg() && BOX.has(path.extname(file).toLowerCase())) return file; // công cụ còn đang tải thì cứ mở thẳng, không đọc được thì đổi sau
        await tools.ensure();
        const id = `${key} ${stamp(file)}`, info = known.get(id) || await tools.probe(file);
        if (!info) throw new Error(tr('Không đọc được file này, có thể file bị hỏng.'));
        known.set(id, info);
        if (!force && playable(file, info)) return file;
        if (!jobs.has(key)) {
          const job = { key, percent: 0, abort: new AbortController() };
          job.done = make(job, file, info).finally(() => { jobs.delete(key); onProgress(); }); job.done.catch(() => {});
          jobs.set(key, job);
        }
      }
      onWait();
      return jobs.get(key).done;
    },
    cached,
    progress: (key) => jobs.get(key)?.percent ?? null,
    cancel: (key) => jobs.get(key)?.abort.abort(),
    stopAll() { for (const j of jobs.values()) j.abort.abort(); },
    touch(key) { try { fs.utimesSync(at(key), now() / 1000, now() / 1000); } catch { /* bài này không phải đổi */ } },
    list: () => fs.readdirSync(out).filter((f) => f.endsWith('.mp4') && !f.includes('.tam.')).flatMap((f) => { try { const s = fs.statSync(path.join(out, f)); return [{ key: f.slice(0, -4), bytes: s.size, used: s.mtimeMs }]; } catch { return []; } }),
    remove(key) { if (jobs.has(key)) return false; try { fs.rmSync(at(key), { force: true }); fs.rmSync(at(key, 'nguon'), { force: true }); return true; } catch { return false; } }, // đang phát thì lần sau xóa tiếp
  };
}
module.exports = { createConverter, playable };
