// Phát một bài đang tải dần: hai luồng hình và tiếng được ghép ngay trong trình phát (MediaSource).
import { tr } from './lang.js';
const AHEAD = 30, BEHIND = 60; // giây giữ sẵn phía trước và phía sau
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Chờ bộ đệm nhận xong một thao tác.
const settled = (buffer) => new Promise((ok, no) => {
  const end = (fn, v) => () => { buffer.removeEventListener('updateend', good); buffer.removeEventListener('error', bad); fn(v); };
  const good = end(ok), bad = end(no, new Error(tr('Trình phát không đọc được đoạn video.')));
  buffer.addEventListener('updateend', good);
  buffer.addEventListener('error', bad);
});

export function playDash(video, { tracks, duration }, onError) {
  const media = new MediaSource(), url = URL.createObjectURL(media);
  let alive = true, seekAbort = new AbortController();
  const finished = new Set();
  const onSeek = () => { seekAbort.abort(); seekAbort = new AbortController(); };
  video.addEventListener('seeking', onSeek);
  video.src = url;

  const grab = async (t, from, to, signal) => {
    const r = await fetch(t.url, { headers: { Range: `bytes=${from}-${to}` }, signal });
    if (!r.ok) throw new Error(tr('Không đọc được đoạn video.'));
    return r.arrayBuffer();
  };
  const append = async (buffer, data) => { const done = settled(buffer); buffer.appendBuffer(data); await done; };
  const bufferedEnd = (buffer, t) => {
    for (let i = 0; i < buffer.buffered.length; i++) if (buffer.buffered.start(i) <= t + 0.3 && buffer.buffered.end(i) > t) return buffer.buffered.end(i);
    return t;
  };

  async function feed(name) {
    const t = tracks[name], buffer = media.addSourceBuffer(t.mime);
    await append(buffer, await grab(t, ...t.init));
    while (alive) {
      const now = video.currentTime, end = bufferedEnd(buffer, now), segment = t.segments.find((s) => s.end > end + 0.05);
      if (!segment) finished.add(name); else finished.delete(name);
      if (finished.size === 2 && media.readyState === 'open' && !media.sourceBuffers[0].updating && !media.sourceBuffers[1].updating) media.endOfStream();
      if (!segment || end - now > AHEAD) { await wait(250); continue; }
      let data;
      const signal = seekAbort.signal;
      try { data = await grab(t, segment.from, segment.to, signal); } catch (e) { if (signal.aborted) continue; throw e; }
      if (!alive) return;
      if (buffer.buffered.length && now - buffer.buffered.start(0) > BEHIND + 30) { const done = settled(buffer); buffer.remove(0, now - BEHIND); await done; }
      await append(buffer, data);
    }
  }

  media.addEventListener('sourceopen', async () => {
    URL.revokeObjectURL(url);
    try {
      media.duration = duration;
      await Promise.all(['v', 'a'].map(feed));
    } catch (e) { if (alive) onError(e); }
  }, { once: true });

  return { stop() { alive = false; seekAbort.abort(); video.removeEventListener('seeking', onSeek); } };
}
