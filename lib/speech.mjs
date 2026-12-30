// Đổi tiếng nói thành chữ bằng mô hình Zipformer chạy trên máy: tính phổ mel kiểu Kaldi rồi dò từng ký hiệu, mỗi khung nhiều nhất một ký hiệu.
export const RATE = 16000;
const SHIFT = 160, SIZE = 400, FFT = 512, BINS = 80, LOW = 20, HIGH = RATE / 2 - 400, FLOOR = Math.log(1.1920929e-7);
const mel = (f) => 1127 * Math.log(1 + f / 700);
const window = Float64Array.from({ length: SIZE }, (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (SIZE - 1))) ** 0.85);
const filters = (() => {
  const from = mel(LOW), step = (mel(HIGH) - from) / (BINS + 1);
  return Array.from({ length: BINS }, (_, b) => {
    const left = from + b * step, middle = left + step, right = middle + step, list = [];
    for (let i = 0; i < FFT / 2; i++) { const m = mel((i * RATE) / FFT); if (m > left && m < right) list.push([i, m <= middle ? (m - left) / step : (right - m) / step]); }
    return list;
  });
})();
const cos = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT)), sin = Float64Array.from({ length: FFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / FFT));
function fft(re, im) {
  for (let i = 1, j = 0; i < FFT; i++) { let bit = FFT >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= FFT; len <<= 1) for (let i = 0, half = len / 2, step = FFT / len; i < FFT; i += len) for (let k = 0; k < half; k++) {
    const a = i + k, b = a + half, c = cos[k * step], s = sin[k * step], x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
}

// pcm: Float32Array 16 kHz trong khoảng -1 tới 1. Trả về số khung × 80.
export function features(pcm) {
  const n = pcm.length, frames = Math.floor((n + SHIFT / 2) / SHIFT), out = new Float32Array(frames * BINS), re = new Float64Array(FFT), im = new Float64Array(FFT);
  const at = (i) => { while (i < 0 || i >= n) i = i < 0 ? -i - 1 : 2 * n - 1 - i; return pcm[i]; };
  for (let f = 0; f < frames; f++) {
    const from = f * SHIFT + SHIFT / 2 - SIZE / 2; let mean = 0;
    re.fill(0); im.fill(0);
    for (let i = 0; i < SIZE; i++) mean += re[i] = at(from + i);
    mean /= SIZE;
    for (let i = 0; i < SIZE; i++) re[i] -= mean;
    for (let i = SIZE - 1; i >= 0; i--) re[i] = (re[i] - 0.97 * re[Math.max(0, i - 1)]) * window[i];
    fft(re, im);
    for (let b = 0; b < BINS; b++) { let sum = 0; for (const [i, w] of filters[b]) sum += w * (re[i] * re[i] + im[i] * im[i]); out[f * BINS + b] = sum > 0 ? Math.max(FLOOR, Math.log(sum)) : FLOOR; }
  }
  return { data: out, frames };
}

// Đoạn có tiếng nói trong bản thu, tính bằng mẫu. Không có tiếng nào đủ to thì trả về null.
export function trim(pcm, { quiet = 0.004, pad = 0.35 } = {}) {
  const step = RATE / 50, loud = [];
  for (let i = 0; i + step <= pcm.length; i += step) { let sum = 0; for (let k = i; k < i + step; k++) sum += pcm[k] * pcm[k]; loud.push(Math.sqrt(sum / step)); }
  if (!loud.length) return null;
  const sorted = [...loud].sort((a, b) => a - b), top = sorted[Math.floor(sorted.length * 0.97)], floor = sorted[Math.floor(sorted.length * 0.1)], edge = Math.max(quiet, floor + (top - floor) * 0.12);
  if (top < quiet) return null;
  const first = loud.findIndex((x) => x > edge), last = loud.findLastIndex((x) => x > edge);
  return first < 0 ? null : [Math.max(0, first * step - pad * RATE) | 0, Math.min(pcm.length, (last + 1) * step + pad * RATE) | 0];
}

export async function createListener(ort, { encoder, decoder, joiner, tokens }) {
  const names = tokens.split('\n').filter(Boolean).map((l) => l.slice(0, l.lastIndexOf(' '))), set = { executionProviders: ['cpu'], graphOptimizationLevel: 'all', intraOpNumThreads: 4, logSeverityLevel: 3 };
  const [e, d, j] = await Promise.all([encoder, decoder, joiner].map((f) => ort.InferenceSession.create(f, set))), run = async (s, list) => { const out = await s.run(Object.fromEntries(s.inputNames.map((n, i) => [n, list[i]]))); return s.outputNames.map((n) => out[n]); };
  const guess = async (a, b) => (await run(d, [new ort.Tensor('int64', BigInt64Array.of(BigInt(a), BigInt(b)), [1, 2])]))[0];
  return async function listen(pcm) {
    const { data, frames } = features(pcm);
    if (frames < 20) return { text: '', sure: 0 };
    const [out, sizes] = await run(e, [new ort.Tensor('float32', data, [1, frames, BINS]), new ort.Tensor('int64', BigInt64Array.of(BigInt(frames)), [1])]), size = out.dims[2], text = [];
    let sure = 0, last = [-1, 0], state = await guess(...last);
    for (let t = 0; t < Number(sizes.data[0]); t++) {
      const [logit] = await run(j, [new ort.Tensor('float32', out.data.slice(t * size, (t + 1) * size), [1, size]), state]);
      let best = 0; for (let i = 1; i < logit.data.length; i++) if (logit.data[i] > logit.data[best]) best = i;
      if (best === 0 || best === 2) continue; // 0 là khoảng trống, 2 là chữ không biết
      let sum = 0; for (const x of logit.data) sum += Math.exp(x - logit.data[best]);
      sure -= Math.log(sum); text.push(names[best]); last = [last[1], best]; state = await guess(...last);
    }
    // sure: trung bình mỗi ký hiệu chắc tới đâu, từ 0 tới 1. Dùng để chọn giữa hai thứ tiếng.
    return { text: text.join('').replaceAll('▁', ' ').replace(/\s+/g, ' ').trim().normalize('NFC').toLowerCase(), sure: text.length ? Math.exp(sure / text.length) : 0 };
  };
}
