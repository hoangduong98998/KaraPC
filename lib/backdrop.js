// Video nền của màn hình chờ: tải sẵn mười phút đầu về máy rồi phát lặp lại.
// Phát thẳng từ YouTube thì hay khựng khi mạng chậm, và mỗi lần khựng là tên kênh cùng các nút của YouTube hiện lên.
const fs = require('fs');
const path = require('path');
const { SegmentedFile } = require('./segmented');
const { parseIndex } = require('./mp4');

const LENGTH = 600, MOST = 300e6; // giây, byte
const HEAD = 1024 * 1024;
const FORMAT = 'bv*[height<=1080][fps<=30][vcodec^=avc1][protocol=https]/bv*[height<=1080][vcodec^=avc1][protocol=https]';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Mục lục cho biết giây thứ mấy nằm ở byte nào: chỉ tải tới hết đoạn đủ dài, không quá nặng.
function cutAt(segments, size, { length = LENGTH, most = MOST } = {}) {
  let end = segments[0].to;
  for (const s of segments) { if (s.start >= length || s.to >= most) break; end = s.to; }
  return Math.min(size, end + 1);
}

// busy: đang tải bài hát thì nhường đường truyền. onChange(id, file): file là đoạn đã có, null là chưa có, false là không tải được.
function createBackdrop({ dir, tools, resolve = null, fetch = globalThis.fetch, busy = () => false, onChange = () => {}, onLog = () => {}, retryWait = 10 * 60 * 1000, pause = 500, yieldWait = 1000 }) {
  const at = (name) => path.join(dir, name), polite = async (...a) => { while (busy()) { await wait(yieldWait); a[1]?.signal?.throwIfAborted(); } return fetch(...a); };
  let id = '', job = null, timer = null, file = null, count = 0; // count: mỗi lượt tải có tên file riêng, vì lượt cũ có thể chưa dừng hẳn khi lượt mới bắt đầu

  async function ask(signal, quick) {
    if (resolve) return resolve(id);
    const out = await tools.yt(['-f', FORMAT, '--match-filters', '!is_live', '--extractor-args', `youtube:skip=hls,dash,translated_subs${quick ? ';player_client=visionos' : ''}`, '-J', '--', `https://www.youtube.com/watch?v=${id}`], { signal });
    const info = JSON.parse(out);
    if (!info?.url || !(info.filesize > 0)) throw new Error('không có bản hình phù hợp');
    return info;
  }

  async function bring(mine, tag, signal) {
    await tools.ensure();
    let info; try { info = await ask(signal, true); } catch (e) { signal.throwIfAborted(); info = await ask(signal, false); }
    const link = (size, name) => {
      signal.throwIfAborted();
      const f = new SegmentedFile({ url: info.url, headers: info.http_headers, size, file: at(name), fetch: polite, pause, renew: async () => { const next = await ask(signal, false); if (next.filesize !== info.filesize) throw new Error('bản hình đã đổi'); return { url: next.url, headers: next.http_headers }; } });
      signal.addEventListener('abort', () => f.cancel(), { once: true });
      return f;
    };
    const first = link(Math.min(info.filesize, HEAD), `${tag}.dau`);
    await first.done;
    const index = parseIndex(await first.head(HEAD));
    if (!index) throw new Error('không có mục lục');
    const size = cutAt(index.segments, info.filesize);
    await link(size, `${tag}.part`).done;
    await tools.runFfmpeg(['-i', at(`${tag}.part`), '-map', '0:v:0', '-c', 'copy', '-t', String(LENGTH), '-movflags', '+faststart', at(`${tag}.xong.mp4`)]);
    signal.throwIfAborted();
    for (let i = 0; ; i++) { try { fs.renameSync(at(`${tag}.xong.mp4`), at(`${mine}.mp4`)); break; } catch (e) { if (i >= 20) throw e; await wait(250); } } // Windows có thể giữ file mới để quét virus
    onLog('đã tải video nền', { id: mine, bytes: fs.statSync(at(`${mine}.mp4`)).size });
  }

  // Chỉ giữ video đang chọn và phần đang tải. File đang phát thì chưa xóa được, lần mở sau xóa tiếp.
  function tidy() { let names = []; try { names = fs.readdirSync(dir); } catch { /* chưa có thư mục */ } for (const f of names) if (f !== `${id}.mp4` && !(job && f.startsWith(`${job.tag}.`))) { try { fs.rmSync(at(f), { force: true }); } catch { /* đang phát */ } } }

  function start(tries = 1) {
    const mine = id, stop = new AbortController(), tag = `tam-${++count}-${mine}`;
    job = { stop, tag, abort: () => stop.abort() }; const own = job;
    fs.mkdirSync(dir, { recursive: true });
    bring(mine, tag, stop.signal).then(() => at(`${mine}.mp4`), (e) => {
      if (stop.signal.aborted) return undefined;
      onLog('chưa tải được video nền', { id: mine, message: String(e.message).slice(0, 200) });
      return false;
    }).then((got) => {
      if (got === undefined || job !== own) return tidy(); // lượt đã bỏ: dọn phần dở của nó
      job = null; file = got; tidy(); onChange(mine, got);
      if (got === false && tries < 3) timer = setTimeout(() => { if (id === mine) start(tries + 1); }, retryWait);
    });
  }

  return {
    want(next) {
      if (next === id) return;
      job?.abort(); job = null; clearTimeout(timer);
      id = next; file = null;
      if (id && fs.existsSync(at(`${id}.mp4`))) file = at(`${id}.mp4`);
      if (id && !file) start();
      tidy();
    },
    file: () => file,
    stop() { job?.abort(); clearTimeout(timer); },
  };
}

module.exports = { createBackdrop, cutAt };
