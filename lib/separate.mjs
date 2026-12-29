// Tách một bản nhạc thành phần nhạc và phần giọng, bằng mô hình MDX-Net chạy ngay trên máy (cách làm theo Ultimate Vocal Remover).
// Chỉ tính toán: nhận mẫu âm thanh và hàm chạy mô hình, không biết gì về file hay cửa sổ.
export const RATE = 44100;
export const MODEL = { fft: 6144, bins: 3072, frames: 256, hop: 1024, gain: 1.022 }; // UVR-MDX-NET-Inst_HQ_3: đầu ra là phần nhạc

// FFT cho cỡ m × 2^k với m lẻ nhỏ (6144 = 3 × 2048).
export function createFft(n) {
  let m = n; while (m % 2 === 0) m /= 2;
  const size = n / m, half = size >> 1, cos = new Float64Array(n), sin = new Float64Array(n), rev = new Uint32Array(size);
  for (let i = 0; i < n; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
  for (let i = 0; i < size; i++) for (let b = 1, t = size >> 1; b < size; b <<= 1, t >>= 1) if (i & b) rev[i] |= t;
  const xr = Array.from({ length: m }, () => new Float64Array(size)), xi = Array.from({ length: m }, () => new Float64Array(size));
  function small(re, im) {
    for (let len = 2; len <= size; len <<= 1) {
      const h = len >> 1, step = n / len;
      for (let k = 0; k < h; k++) {
        const c = cos[k * step], s = sin[k * step];
        for (let a = k; a < size; a += len) {
          const b = a + h, x = re[b] * c + im[b] * s, y = im[b] * c - re[b] * s;
          re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
        }
      }
    }
  }
  // Biến đổi tại chỗ. Muốn biến đổi ngược thì đổi chỗ hai mảng re và im.
  return function fft(re, im) {
    for (let j = 0; j < m; j++) { const r = xr[j], q = xi[j]; for (let i = 0; i < size; i++) { const at = rev[i] * m + j; r[i] = re[at]; q[i] = im[at]; } if (half) small(r, q); }
    for (let k = 0; k < n; k++) {
      let a = 0, b = 0; const at = k % size;
      for (let j = 0; j < m; j++) { const w = (j * k) % n, c = cos[w], s = sin[w], r = xr[j][at], q = xi[j][at]; a += r * c + q * s; b += q * c - r * s; }
      re[k] = a; im[k] = b;
    }
  };
}

// Bài được cắt thành các phần gối đầu lên nhau một chút, mỗi phần gần 6 giây, để làm phần nào trước cũng được.
export function cut(total, { fft, frames, hop } = MODEL, overlap = 0.2) {
  const trim = fft / 2, chunk = hop * (frames - 1), core = chunk - 2 * trim, step = Math.round(core * (1 - overlap));
  return { trim, chunk, core, step, fade: core - step, parts: Math.max(1, Math.ceil((total - core) / step) + 1) };
}

// Hai việc nặng ngoài mô hình: before đổi âm thanh thành phổ, after đổi phổ mô hình trả về thành âm thanh. Mỗi luồng giữ một bộ riêng.
export function createStft(model = MODEL) {
  const { fft: N, bins, frames, hop } = model, { trim, chunk, core } = cut(0, model), fft = createFft(N), hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const re = new Float64Array(N), im = new Float64Array(N), norm = new Float64Array(chunk + N), size = bins * frames;
  for (let f = 0; f < frames; f++) for (let i = 0; i < N; i++) norm[f * hop + i] += hann[i] * hann[i];
  return {
    size: 4 * size,
    // mix: mẫu trái, phải xen kẽ. from: mẫu đầu tiên của phần này (tính cả phần đệm). input: [4, bins, frames].
    before(mix, from, input) {
      const total = mix.length >> 1;
      for (let f = 0; f < frames; f++) {
        // Hai kênh đi chung một lượt FFT: trái là phần thực, phải là phần ảo.
        for (let i = 0; i < N; i++) {
          let p = f * hop + i - trim; // đoạn được soi gương ở hai đầu, như khi huấn luyện
          if (p < 0) p = -p; else if (p >= chunk) p = 2 * chunk - 2 - p;
          const s = from + p, w = s < 0 || s >= total ? 0 : hann[i];
          re[i] = w && mix[2 * s] * w; im[i] = w && mix[2 * s + 1] * w;
        }
        fft(re, im);
        for (let b = 0; b < bins; b++) {
          const c = b ? N - b : 0, o = b * frames + f, mute = b < 3 ? 0 : 0.5;
          input[o] = (re[b] + re[c]) * mute; input[size + o] = (im[b] - im[c]) * mute;
          input[2 * size + o] = (im[b] + im[c]) * mute; input[3 * size + o] = (re[c] - re[b]) * mute;
        }
      }
    },
    // wave: chỗ nhận core mẫu trái, phải xen kẽ.
    after(out, wave) {
      const sum = new Float64Array(2 * (chunk + N));
      for (let f = 0; f < frames; f++) {
        re.fill(0); im.fill(0);
        for (let b = 0; b < bins; b++) {
          const o = b * frames + f, lr = out[o], li = out[size + o], rr = out[2 * size + o], ri = out[3 * size + o];
          re[b] = lr - ri; im[b] = li + rr;
          if (b) { re[N - b] = lr + ri; im[N - b] = rr - li; }
        }
        fft(im, re); // biến đổi ngược
        for (let i = 0; i < N; i++) { const p = 2 * (f * hop + i), w = hann[i] / N; sum[p] += re[i] * w; sum[p + 1] += im[i] * w; }
      }
      for (let i = 0; i < core; i++) { const p = i + 2 * trim, w = 1 / norm[p]; wave[2 * i] = sum[2 * p] * w; wave[2 * i + 1] = sum[2 * p + 1] * w; }
    },
  };
}

// Ghép các phần lại. add trả về các đoạn đã xong hẳn [mẫu đầu, mẫu cuối), để phát được ngay trong lúc tách.
export function createJoiner(total, plan) {
  const { core, step, fade, parts } = plan, sum = new Float32Array(2 * total), done = new Uint8Array(parts);
  return {
    sum,
    add(part, wave) {
      const base = part * step, n = Math.min(core, total - base);
      for (let i = 0; i < n; i++) {
        const w = Math.min(1, part ? (i + 1) / (fade + 1) : 1, part < parts - 1 ? (core - i) / (fade + 1) : 1), s = 2 * (base + i);
        sum[s] += wave[2 * i] * w; sum[s + 1] += wave[2 * i + 1] * w;
      }
      done[part] = 1;
      const from = part && !done[part - 1] ? base + fade : base, to = part === parts - 1 ? total : done[part + 1] ? base + core : base + step;
      return [from, Math.min(total, to)];
    },
  };
}

// Tách trọn một bài trong một luồng, dùng khi kiểm tra. run(input) nhận và trả Float32Array [4, bins, frames].
export async function separate(mix, run, { model = MODEL, overlap } = {}) {
  const total = mix.length >> 1, plan = cut(total, model, overlap), stft = createStft(model), join = createJoiner(total, plan), input = new Float32Array(stft.size), wave = new Float32Array(2 * plan.core);
  for (let p = 0; p < plan.parts; p++) { stft.before(mix, p * plan.step - plan.trim, input); stft.after(await run(input), wave); join.add(p, wave); }
  const music = join.sum.map((x) => x * model.gain);
  return { music, voice: mix.map((x, i) => x - music[i]) };
}
