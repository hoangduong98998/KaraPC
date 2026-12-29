// Đo cao độ bằng thuật toán YIN. Chạy được cả trong trình duyệt và Node.
export const MIN_HZ = 75;
export const MAX_HZ = 1100;

export function rmsDb(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return 10 * Math.log10(s / buf.length + 1e-12);
}

// Trả về { hz, clarity } hoặc null khi không có cao độ rõ ràng.
export function detectPitch(buf, sampleRate, threshold = 0.15) {
  const tauMin = Math.floor(sampleRate / MAX_HZ);
  const tauMax = Math.min(Math.ceil(sampleRate / MIN_HZ), Math.floor(buf.length / 2));
  const w = buf.length - tauMax;
  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0;
    for (let i = 0; i < w; i++) {
      const x = buf[i] - buf[i + tau];
      sum += x * x;
    }
    d[tau] = sum;
  }
  let running = 0;
  d[0] = 1;
  for (let tau = 1; tau <= tauMax; tau++) {
    running += d[tau];
    d[tau] = running > 0 ? (d[tau] * tau) / running : 1;
  }
  let tau = tauMin;
  while (tau < tauMax && d[tau] >= threshold) tau++;
  if (tau >= tauMax) return null;
  while (tau + 1 < tauMax && d[tau + 1] < d[tau]) tau++;
  const a = d[tau - 1], b = d[tau], c = d[tau + 1];
  const denom = a - 2 * b + c;
  const shift = denom ? (0.5 * (a - c)) / denom : 0;
  const hz = sampleRate / (tau + shift);
  if (hz < MIN_HZ || hz > MAX_HZ) return null;
  return { hz, clarity: 1 - b };
}

export const hzToMidi = (hz) => 69 + 12 * Math.log2(hz / 440);

const NAMES = ['Đô', 'Đô thăng', 'Rê', 'Rê thăng', 'Mi', 'Fa', 'Fa thăng', 'Son', 'Son thăng', 'La', 'La thăng', 'Si'];
export function noteName(midi, tr = (name) => name) {
  const n = Math.round(midi);
  return `${tr(NAMES[((n % 12) + 12) % 12])} ${Math.floor(n / 12) - 1}`;
}

// Tóm tắt một đoạn thu: frames = [{ db, midi|null }]
export function summarize(frames, gateDb) {
  const loud = frames.filter((f) => f.db > gateDb);
  const voiced = loud.filter((f) => f.midi !== null);
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  // Độ rung lệch của đoạn ngân dài nhất, tính bằng cent (100 cent = nửa cung).
  let best = [], run = [];
  for (const f of frames) {
    const last = run[run.length - 1];
    if (f.db > gateDb && f.midi !== null && (last === undefined || Math.abs(f.midi - last) < 0.8)) run.push(f.midi);
    else { if (run.length > best.length) best = run; run = f.midi !== null && f.db > gateDb ? [f.midi] : []; }
  }
  if (run.length > best.length) best = run;
  const m = mean(best);
  const sd = best.length > 3 ? Math.sqrt(mean(best.map((x) => (x - m) ** 2))) * 100 : null;
  return {
    frames: frames.length,
    meanDb: mean(frames.map((f) => f.db)),
    loudRatio: frames.length ? loud.length / frames.length : 0,
    voicedRatio: loud.length ? voiced.length / loud.length : 0,
    longestNoteFrames: best.length,
    longestNoteMidi: m,
    longestNoteCents: sd,
  };
}
