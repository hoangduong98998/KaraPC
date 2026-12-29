// Nghe trước phần nhạc để biết từng lúc bài hát ở giọng nào, gồm những nốt nào.
// Nhờ vậy chấm được giọng hát có hợp với nhạc hay không, dù video không kèm giai điệu mẫu.
const RATE = 11025, SIZE = 4096, HOP = 2048;
// Mức quen thuộc của từng nốt trong giọng trưởng và giọng thứ, theo Temperley.
const MAJOR = [5, 2, 3.5, 2, 4.5, 4, 2, 4.5, 2, 3.5, 1.5, 4];
const MINOR = [5, 2, 3.5, 4.5, 2, 4, 2, 4.5, 3.5, 2, 1.5, 4];
const SCALES = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10, 11]]; // trưởng, và thứ (gồm cả bậc bảy nâng)
const BLOCK = 5, AROUND = 10; // đoán giọng cho từng khối 5 giây, nghe thêm 10 giây hai bên
const INSIDE = 2, EIGHT = 0.03; // phần nhạc nằm trong giọng được tính thêm bao nhiêu, và bớt cho giọng thứ vì có tám nốt
const STAY = 0.2; // chỉ đổi giọng giữa bài khi thấy rõ
const pause = () => new Promise((r) => setImmediate(r));

const COS = Float64Array.from({ length: SIZE / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE));
const SIN = Float64Array.from({ length: SIZE / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / SIZE));
const HANN = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
const REVERSE = Uint16Array.from({ length: SIZE }, (_, i) => { let r = 0; for (let b = 1, m = SIZE >> 1; b < SIZE; b <<= 1, m >>= 1) if (i & b) r |= m; return r; });
function fft(re, im) {
  for (let i = 0; i < SIZE; i++) { const j = REVERSE[i]; if (j > i) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= SIZE; len <<= 1) {
    const half = len >> 1, step = SIZE / len;
    for (let i = 0; i < SIZE; i += len) for (let k = 0; k < half; k++) {
      const c = COS[k * step], s = SIN[k * step], a = i + k, b = a + half;
      const x = re[b] * c + im[b] * s, y = im[b] * c - re[b] * s;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}

const rotate = (profile, k) => Array.from({ length: 12 }, (_, i) => profile[(i - k + 12) % 12]);
const KEYS = [MAJOR, MINOR].flatMap((p, minor) => Array.from({ length: 12 }, (_, k) => {
  const q = rotate(p, k), m = q.reduce((a, b) => a + b) / 12, d = q.map((x) => x - m), n = Math.hypot(...d);
  return { tonic: k, minor: !!minor, profile: d.map((x) => x / n), mask: SCALES[minor].reduce((bits, x) => bits | (1 << ((x + k) % 12)), 0) };
}));
function bestKey(chroma, favorite = null) {
  const m = chroma.reduce((a, b) => a + b) / 12, d = chroma.map((x) => x - m), n = Math.hypot(...d) || 1, all = m * 12 || 1;
  let best = null;
  for (const k of KEYS) {
    const inside = chroma.reduce((s, x, i) => s + (k.mask & (1 << i) ? x : 0), 0) / all - (k.minor ? EIGHT : 0);
    const score = k.profile.reduce((s, x, i) => s + x * d[i], 0) / n + INSIDE * inside + (k === favorite ? STAY : 0);
    if (!best || score > best.score) best = { key: k, score };
  }
  return best;
}

// Các đỉnh trong phổ của từng khung: [cao độ MIDI, độ mạnh, ...], và độ lệch chung so với nốt chuẩn.
async function listen(pcm) {
  const frames = Math.max(0, Math.floor((pcm.length - SIZE) / HOP) + 1), peaks = [];
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE), mag = new Float64Array(SIZE / 2);
  const lo = Math.ceil((90 * SIZE) / RATE), hi = Math.floor((1600 * SIZE) / RATE);
  let sx = 0, sy = 0;
  for (let f = 0; f < frames; f++) {
    if (f % 64 === 63) await pause(); // không làm khựng phần mềm
    for (let i = 0; i < SIZE; i++) { re[i] = (pcm[f * HOP + i] / 32768) * HANN[i]; im[i] = 0; }
    fft(re, im);
    let top = 0;
    for (let i = lo - 1; i <= hi + 1; i++) { mag[i] = Math.hypot(re[i], im[i]); if (mag[i] > top) top = mag[i]; }
    const list = [];
    if (top > 0.5) for (let i = lo; i <= hi; i++) {
      if (mag[i] < top * 0.03 || mag[i] <= mag[i - 1] || mag[i] < mag[i + 1]) continue;
      const a = Math.log(mag[i - 1] + 1e-9), b = Math.log(mag[i]), c = Math.log(mag[i + 1] + 1e-9), at = i + (0.5 * (a - c)) / (a - 2 * b + c || 1);
      const midi = 69 + 12 * Math.log2((at * RATE) / SIZE / 440), weight = Math.sqrt(mag[i] / top), off = 2 * Math.PI * (midi - Math.round(midi));
      sx += weight * Math.cos(off); sy += weight * Math.sin(off);
      list.push(midi, weight);
    }
    peaks.push(list);
  }
  return { peaks, tuning: Math.atan2(sy, sx) / (2 * Math.PI) };
}
const pour = (c, list, tuning) => { for (let i = 0; i < list.length; i += 2) c[((Math.round(list[i] - tuning) % 12) + 12) % 12] += list[i + 1]; return c; };
// Mỗi khung một bộ 12 nốt, để so hai bản của cùng một bài (lib/align.mjs).
async function frames(pcm) {
  const { peaks, tuning } = await listen(pcm);
  return { step: HOP / RATE, tuning: Math.round(tuning * 100), chroma: peaks.map((list) => pour(new Array(12).fill(0), list, tuning)) };
}

// pcm: âm thanh một kênh, 11025 Hz. Trả về độ lệch chuẩn của nhạc (cent) và mỗi giây một bộ nốt hợp giọng, hợp hợp âm.
async function analyze(pcm) {
  const { peaks, tuning } = await listen(pcm), seconds = Math.ceil(pcm.length / RATE), perSecond = RATE / HOP;
  const chroma = Array.from({ length: seconds }, () => new Array(12).fill(0));
  peaks.forEach((list, f) => pour(chroma[Math.min(seconds - 1, Math.floor((f + 1) / perSecond))], list, tuning));
  const sum = (from, to) => { const s = new Array(12).fill(0); for (let i = Math.max(0, from); i < Math.min(seconds, to); i++) for (let k = 0; k < 12; k++) s[k] += chroma[i][k]; return s; };
  const whole = bestKey(sum(0, seconds)), scale = [], chord = [];
  for (let s = 0; s < seconds; s++) {
    if (s % BLOCK === 0) scale[s] = bestKey(sum(s - AROUND, s + BLOCK + AROUND), whole?.key).key.mask; else scale[s] = scale[s - 1];
    const near = sum(s - 1, s + 2), order = near.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
    chord[s] = order[0][0] > 0 ? order.slice(0, 4).filter(([v]) => v > order[0][0] * 0.35).reduce((bits, [, i]) => bits | (1 << i), 0) : 0;
  }
  return { tuning: Math.round(tuning * 100), key: whole && { tonic: whole.key.tonic, minor: whole.key.minor }, scale, chord };
}

module.exports = { analyze, frames, RATE };
