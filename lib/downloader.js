// Tải video YouTube về thư mục tạm để dùng được đổi tông và hiệu ứng. Giữ bao lâu, xóa bài nào là việc của shelf.js.
// Bài mở được ngay khi có vài giây đầu (open), phần còn lại tải tiếp ở phía sau (get).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SegmentedFile } = require('./segmented');
const { parseIndex } = require('./mp4');
const { blocked, gone } = require('./refusal');
const { openStore } = require('./store');
const { tr } = require('./lang');

const LIVE = 'bv*[height<=1080][vcodec^=avc1][protocol=https]+ba[acodec^=mp4a][protocol=https]';
const FORMAT = [
  'bv*[height<=1080][vcodec^=avc1]+ba[acodec^=mp4a]', 'b[height<=1080][ext=mp4]', 'bv*[height<=1080]+ba', 'b',
].join('/');
const plain = (s) => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim(); // cùng một chữ có dấu có hai cách ghi, đưa về một cách để so được
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Windows có thể giữ file mới tạo một lúc để quét virus, nên đổi tên cần thử lại vài lần.
async function rename(from, to) {
  for (let i = 0; ; i++) { try { return fs.renameSync(from, to); } catch (e) { if (i >= 20) throw e; await wait(250); } }
}

function createDownloader({ dir, tools, resolve = null, fetch = globalThis.fetch, now = Date.now, retryWait = 5000, linkPause = 500, onProgress = () => {}, onLog = () => {} }) {
  const cache = path.join(dir, 'video-tam');
  const indexFile = path.join(cache, 'danh-sach.json');
  const at = (name) => path.join(cache, name);
  fs.mkdirSync(cache, { recursive: true });

  const book = openStore(indexFile, { onError: (e) => onLog('không lưu được danh sách video', { message: e.message }) }), index = book.value || {};
  const saveIndex = () => book.save(index);
  const jobs = new Map();
  const pages = new Map(Object.entries(index).filter(([, e]) => e.url)); // bài từ trang khác YouTube: mã tự đặt -> { url, title, duration, channel }
  const sungEarly = new Map(); // bài được hát ngay khi còn đang tải
  const names = new Map(); // tên kênh của bài sắp tải, để danh sách đã tải có đủ thông tin
  const held = new Set(); // bài đã mở để phát, còn cần hai file tải dần

  // Lỗi thường do YouTube vừa thay đổi hoặc tạm chặn: lấy bản yt-dlp mới nhất rồi thử lại, tối đa ba lần.
  async function persist(id, signal, task) {
    for (let attempt = 1; ; attempt++) {
      try { return await task(); } catch (e) {
        if (signal.aborted || (!blocked(e.message) && (gone(e.message) || attempt >= 2))) throw e;
        if (attempt >= 3) throw new Error(tr('YouTube đang tạm chặn việc tải. Hãy thử lại sau ít phút.'));
        onLog('tải lỗi, thử lại', { id, attempt, message: e.message.slice(0, 200) });
        if (attempt === 1) await tools.refresh().catch(() => {}); else await wait(retryWait);
      }
    }
  }

  // Hỏi YouTube địa chỉ của phần hình và phần tiếng. Hỏi một nguồn cho nhanh (khoảng 4 giây),
  // không được thì hỏi như mặc định của yt-dlp (5 đến 8 giây).
  async function ask(id, signal, quick = true) {
    if (resolve) return resolve(id);
    const query = (format, more) => tools.yt(['-f', format, '--match-filters', '!is_live', '--extractor-args', `youtube:skip=hls,dash,translated_subs${more}`, '-J', '--', `https://www.youtube.com/watch?v=${id}`], { signal });
    let out = null;
    if (quick) {
      try { out = await query(LIVE, ';player_client=visionos'); } catch (e) {
        if (signal.aborted) throw e;
        onLog('hỏi nhanh không được', { id, message: e.message.slice(0, 200) });
      }
    }
    const info = JSON.parse(out ?? await query(`${LIVE}/${FORMAT}`, ''));
    if (!info) throw new Error(tr('Video này đang phát trực tiếp nên không tải được.'));
    return info;
  }
  function pair(info) {
    const [v, a] = info.requested_formats || [];
    const good = (f) => f && f.protocol === 'https' && f.ext !== 'webm' && f.filesize > 0;
    return good(v) && good(a) ? { v, a } : null;
  }

  // Link trang khác: lấy tên bài, đặt cho nó một mã cùng dạng với mã YouTube để dùng chung kho tạm.
  async function look(url) {
    let info;
    try {
      await tools.ensure();
      info = JSON.parse(await tools.yt(['-f', FORMAT, '--match-filters', '!is_live', '--playlist-items', '1', '-J', '--', url]));
      if (info?.entries) info = info.entries[0];
    } catch (e) { onLog('không đọc được link', { message: e.message.slice(0, 200) }); }
    if (!info) throw new Error(tr('Không lấy được video từ link này. Trang chưa được hỗ trợ, hoặc video cần đăng nhập.'));
    const id = 'w' + crypto.createHash('sha256').update(url).digest('base64url').slice(0, 10);
    pages.set(id, { url, title: plain(info.title) || tr('Video từ link'), duration: Math.round(info.duration || 0), channel: info.uploader || new URL(url).hostname });
    return { id, ...pages.get(id) };
  }

  // Cách nhanh: tự tải hai file, trả về ngay khi đọc được mục lục.
  async function startLive(job, info) {
    const { id } = job, two = pair(info);
    if (!two) return null;
    const files = {};
    const asks = [], used = { v: 0, a: 0 }; // hình và tiếng cùng hỏng thì dùng chung một lần xin link
    const renew = (k) => async (why) => {
      const n = used[k]++;
      if (!asks[n]) { onLog('xin lại link', { id, message: why.message }); asks[n] = ask(id, job.abort.signal, n % 2 === 0); }
      const f = pair(await asks[n])?.[k];
      if (!f || f.filesize !== two[k].filesize) throw new Error(tr('Không lấy lại được link video.'));
      return { url: f.url, headers: f.http_headers };
    };
    const progress = () => { job.percent = Math.round(((files.v.bytes + files.a.bytes) / (files.v.size + files.a.size)) * 100); onProgress({ step: 'video', id, percent: job.percent }); };
    for (const k of ['a', 'v']) files[k] = new SegmentedFile({ url: two[k].url, headers: two[k].http_headers, size: two[k].filesize, file: at(`${id}.${k}.part`), fetch, renew: renew(k), pause: linkPause, onProgress: () => files.v && progress() });
    const stop = () => { files.v.cancel(); files.a.cancel(); };
    job.abort.signal.addEventListener('abort', stop, { once: true });
    const tracks = {};
    try {
      for (const k of ['v', 'a']) {
        const found = parseIndex(await files[k].head());
        if (!found) throw new Error('không có mục lục');
        const codec = k === 'v' ? two.v.vcodec : two.a.acodec;
        tracks[k] = { ...found, mime: `${k === 'v' ? 'video' : 'audio'}/mp4; codecs="${codec}"`, source: files[k] };
      }
    } catch (e) {
      stop();
      await Promise.allSettled([files.v.done, files.a.done]);
      if (job.abort.signal.aborted || files.v.error || files.a.error) throw files.v.error || files.a.error || e;
      return null;
    }
    const result = { id, title: plain(info.title) || id, duration: info.duration || tracks.v.segments.at(-1).end, tracks };
    result.finished = (async () => {
      await Promise.all([files.v.done, files.a.done]);
      await tools.runFfmpeg(['-i', files.v.file, '-i', files.a.file, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-movflags', '+faststart', at(`${id}.xong.mp4`)]);
      await rename(at(`${id}.xong.mp4`), at(`${id}.mp4`));
    })();
    result.finished.catch(() => {});
    return result;
  }

  // Cách chắc: để yt-dlp tải trọn rồi ghép. Dùng khi video không có bản phân đoạn phù hợp.
  async function downloadWhole(job) {
    const { id } = job, escape = (s) => s.replace(/%/g, '%%');
    let part = 0, last = null;
    await tools.yt([
      '--no-mtime', '--retries', '3', '--match-filters', '!is_live', '--max-filesize', '1500M',
      '-f', FORMAT, '--merge-output-format', 'mp4', '--remux-video', 'mp4',
      ...(tools.ffmpeg() ? ['--ffmpeg-location', tools.ffmpeg()] : []),
      '--progress', '--newline', '--progress-template', 'download:KARA|%(info.format_id)s|%(progress._percent)s',
      '-o', path.join(escape(cache), `${id}.%(ext)s`), '--', pages.get(id)?.url || `https://www.youtube.com/watch?v=${id}`,
    ], {
      signal: job.abort.signal,
      onLine: (l) => {
        const [tag, format, percent] = l.split('|');
        if (tag !== 'KARA') return;
        if (format !== last) { part++; last = format; }
        const p = parseFloat(percent) || 0;
        job.percent = Math.round(part <= 1 ? p * 0.9 : 90 + p * 0.09);
        onProgress({ step: 'video', id, percent: job.percent });
      },
    });
    if (!fs.existsSync(at(`${id}.mp4`))) throw new Error(tr('yt-dlp không tạo được file video.'));
  }

  function cached(id) {
    const e = index[id];
    if (!e || !fs.existsSync(at(`${id}.mp4`))) return null;
    return { id, file: at(`${id}.mp4`), title: e.title, duration: e.duration };
  }

  function start(id) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw new Error(tr('Mã video không hợp lệ.'));
    if (jobs.has(id)) return jobs.get(id);
    const job = { id, percent: 0, abort: new AbortController() };
    job.first = (async () => {
      await tools.ensure();
      const page = pages.get(id), info = page || await persist(id, job.abort.signal, () => ask(id, job.abort.signal));
      const quick = page ? null : await startLive(job, info);
      if (!quick) await persist(id, job.abort.signal, () => downloadWhole(job));
      job.info = info;
      return quick;
    })();
    job.done = job.first.then(async (quick) => {
      if (quick) await quick.finished;
      const url = pages.get(id)?.url, channel = names.get(id) || job.info.channel || job.info.uploader || '';
      index[id] = { title: plain(job.info.title) || id, channel, duration: job.info.duration || 0, at: now(), bytes: fs.statSync(at(`${id}.mp4`)).size, sung: sungEarly.get(id) || 0, ...(url ? { url } : {}) };
      sungEarly.delete(id);
      saveIndex();
      return cached(id);
    }).finally(() => {
      jobs.delete(id);
      if (held.has(id)) return; // đang phát, dọn khi hát xong
      if (index[id]) dropParts(id); else removeFiles(id);
    });
    job.first.catch(() => {});
    job.done.catch(() => {});
    jobs.set(id, job);
    return job;
  }

  // Tải trọn một video (dùng để tải sẵn hàng chờ). Gọi lại khi đang tải thì dùng chung một lượt.
  async function get(id) { return cached(id) || start(id).done; }

  // Mở để phát: file đã tải xong, hoặc hai luồng đang tải dần.
  async function open(id) {
    const hit = cached(id);
    if (hit) return hit;
    held.add(id);
    const job = start(id);
    return (await job.first) || job.done;
  }

  // Bài đã phát xong: bỏ hai file tải dần, chỉ giữ file đã ghép.
  function release(id) {
    if (!held.delete(id) || jobs.has(id)) return;
    if (index[id]) dropParts(id); else removeFiles(id);
  }
  function dropParts(id) {
    for (const k of ['v', 'a']) { try { fs.rmSync(at(`${id}.${k}.part`), { force: true }); } catch { /* sweep sẽ dọn */ } }
  }

  function removeFiles(id) {
    for (const f of fs.readdirSync(cache)) {
      if (!f.startsWith(id + '.')) continue;
      try { fs.rmSync(at(f), { force: true }); } catch { return false; } // file đang phát, lần sau xóa tiếp
    }
    return true;
  }

  // Xóa hẳn các video đã chọn. Trả về những video xóa được, video đang phát hoặc đang tải thì giữ lại.
  function remove(ids) {
    const gone = ids.filter((id) => index[id] && !held.has(id) && !jobs.has(id) && removeFiles(id));
    for (const id of gone) delete index[id];
    if (gone.length) saveIndex();
    return gone;
  }
  // Dọn file dở dang. Bài đang phát được giữ lại đến khi hát xong.
  function sweep(inUse = null) {
    for (const id of [...held]) if (id !== inUse) release(id);
    const lost = Object.keys(index).filter((id) => !jobs.has(id) && !fs.existsSync(at(`${id}.mp4`))); // file bị xóa bằng tay
    for (const id of lost) delete index[id];
    let found = 0;
    for (const f of fs.readdirSync(cache)) {
      const id = f.slice(0, 11), whole = f === `${id}.mp4`;
      if (f.startsWith(path.basename(indexFile)) || id === inUse || jobs.has(id)) continue;
      try {
        // Video còn nguyên mà không có trong danh sách (danh sách từng bị hỏng): ghi lại vào danh sách, không xóa. Tính như vừa tải.
        if (whole && !index[id]) { index[id] = { title: '', channel: '', duration: 0, at: now(), bytes: fs.statSync(at(f)).size, sung: 0 }; found++; } else if ((!index[id] && !whole) || f.endsWith('.part')) fs.rmSync(at(f), { force: true });
      } catch { /* thử lại lần sau */ }
    }
    if (found) onLog('ghi lại video vào danh sách', { found });
    if (lost.length || found) saveIndex();
  }

  return {
    get, open, cached, remove, sweep, release, look,
    know: (song) => { if (song.url) pages.set(song.id, song); if (song.channel) names.set(song.id, song.channel); },
    touch: (id) => { if (index[id]) { index[id].sung = now(); saveIndex(); } else if (jobs.has(id)) sungEarly.set(id, now()); }, // vừa hát bài này
    page: (id) => pages.get(id)?.url || null,
    cancel: (id) => jobs.get(id)?.abort.abort(),
    progress: (id) => (jobs.has(id) ? jobs.get(id).percent : null),
    list: () => Object.entries(index).map(([id, e]) => ({ id, title: e.title, channel: e.channel || '', duration: e.duration, bytes: e.bytes, at: e.at, sung: e.sung || 0 })),
    cacheDir: cache,
    idle: () => !jobs.size && !held.size,
    stopAll() { for (const j of jobs.values()) j.abort.abort(); },
  };
}

module.exports = { createDownloader };
