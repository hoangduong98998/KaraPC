// Luồng phụ: so hai bản của cùng một bài theo phần nhạc, và đọc màu chữ karaoke trong hình. Làm ở đây để phần mềm không khựng.
const { parentPort, workerData } = require('worker_threads');
const { spawn } = require('child_process');
const os = require('os');
let child = null, slow = false;
parentPort.on('message', (m) => {
  if (m?.slow !== undefined) { slow = m.slow; return; }
  if (child) child.kill(); else process.exit(); }); // phần chính bảo dừng

// lines, notes: các câu chữ của bản này và nốt ca sĩ của bản kia, có thì khớp kỹ hơn.
// here, there: tiếng của hai bản, hoặc phần nốt nhạc đã tính ở lần so trước (trả về kèm kết quả để lần sau khỏi tính lại).
async function match({ here, there, lines, notes }) {
  const { frames } = require('./harmony'), { align, follow } = await import('./align.mjs'), a = here.chroma ? here : await frames(here), b = there.chroma ? there : await frames(there);
  return { ...(lines && notes ? follow(a, b, lines, notes) : align(a, b)), here: a, there: b };
}
// duet: tên video ghi là song ca, nên chữ nhiều màu rất có thể là lời của hai người.
async function lines({ ffmpeg, file, duet }) {
  const { createLineFinder, whoSings, lyrics, FRAME } = await import('./lyric-lines.mjs'), { w, h, fps } = FRAME, size = w * h * 3, finder = createLineFinder();
  // Việc này chạy ngay lúc đang hát. Để ffmpeg dùng hết các nhân thì card đồ họa liền trong CPU bị thiếu điện, hình chiếu ra TV 4K bị khựng.
  // Nên chỉ dùng hai luồng, và bỏ qua các hình mà hình khác không cần tới (mỗi giây chỉ xem vài hình): đỡ khoảng bốn phần mười công việc.
  child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-threads', '2', '-skip_loop_filter', 'all', '-skip_frame', 'noref', '-i', file, '-an', '-sn', '-t', '900', '-vf', `fps=${fps},scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=area,pad=${w}:${h}:-1:-1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* chạy ở mức thường */ }
  const closed = new Promise((ok, no) => { child.on('error', no); child.on('close', (code) => (code ? no(new Error('Không đọc được hình của video.')) : ok())); }); closed.catch(() => {});
  const frame = new Uint8Array(size); let at = 0;
  for await (const d of child.stdout) for (let p = 0; p < d.length;) { const n = Math.min(size - at, d.length - p); frame.set(d.subarray(p, p + n), at); at += n; p += n; if (at === size) { finder.push(frame); at = 0; if (slow) await new Promise((r) => setTimeout(r, 40)); } }
  await closed; // ffmpeg hỏng giữa chừng thì không được coi là video không có chữ
  const found = finder.end();
  return { all: lyrics(found), ...whoSings(found, duet) };
}
({ match, lines })[workerData.name](workerData).then((result) => parentPort.postMessage({ result }), (e) => parentPort.postMessage({ error: e.message }));
