// Chấm điểm giọng hát từ cao độ đo được mỗi 40 ms. Chỉ tính toán, không biết gì về micro hay giao diện.
// Bài đã tách giọng ca sĩ thì so từng nốt với ca sĩ (note, lib/melody.mjs). Bài khác không có giai điệu mẫu nên chỉ so nốt hát với nốt hợp nhạc (tune, lib/harmony.js).
import { compare } from './melody.mjs';
export const LEVELS = { de: { name: 'Dễ', floor: 60, curve: 0.7 }, vua: { name: 'Vừa', floor: 40, curve: 0.9 }, kho: { name: 'Khó', floor: 0, curve: 1.2 } };
export const PARTS = { note: 'Đúng nốt', tune: 'Đúng tông', steady: 'Giữ nốt', full: 'Hát đủ bài', hold: 'Ngân, rung', feel: 'Biểu cảm' };
const WEIGHTS = { note: 0.6, tune: 0.5, steady: 0.15, full: 0.1, hold: 0.1, feel: 0.15 };
const MIN_SUNG = 8; // giây hát tối thiểu mới có điểm
const ENOUGH = 0.5; // hát chưa được nửa phần cần hát thì điểm giảm theo, để hát vài câu không được điểm cao
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };

// share: phần bài mà người này phải hát, thi chung một bài thì mỗi bên một nửa.
export function createScorer({ step = 0.04, share = 1 } = {}) {
  const levels = new Array(101).fill(0); // biểu đồ mức to nhỏ từ -100 đến 0 dB, để tự tìm mức nền của micro
  let heard = 0, gate = -50, run = [], gap = 0, sung = 0, first = null, last = 0, loud = 0;
  const notes = [], frames = [], played = new Set(); // played: các giây của bài đã chạy qua, để đoạn bị tua bỏ không tính là hát thiếu

  const quantile = (part) => { let n = heard * part, i = 0; while (i < 100 && (n -= levels[i]) > 0) i++; return i - 100; };
  // Trên mức nền 10 dB, nhưng luôn thấp hơn tiếng hát lớn nhất 12 dB để người hát liền một mạch không bị mất tiếng.
  const findGate = () => { gate = clamp(Math.min(quantile(0.1) + 10, quantile(0.9) - 12), -58, -24); };
  function close() {
    const length = run.reduce((a, f) => a + f.dt, 0);
    if (length >= 0.12) {
      const pitch = run.map((f) => f.midi), mid = median(pitch), smooth = pitch.map((_, i) => mean(pitch.slice(Math.max(0, i - 3), i + 4)));
      const wave = pitch.map((p, i) => p - smooth[i]), swing = Math.sqrt(mean(wave.map((x) => x * x)));
      let turns = 0;
      for (let i = 1; i < wave.length; i++) if (Math.sign(wave[i]) !== Math.sign(wave[i - 1])) turns++;
      const hz = turns / 2 / length;
      notes.push({ t: run[0].t, length, midi: mid, drift: Math.sqrt(mean(smooth.map((x) => (x - mid) ** 2))), vibrato: length >= 0.6 && swing > 0.12 && swing < 1 && hz >= 3.5 && hz <= 8.5,
        swing, db: mean(run.map((f) => f.db)), key: run[0].key });
    }
    run = []; gap = 0;
  }
  // t: giây trong bài. midi: null khi không có cao độ. key: số nửa cung nhạc đang được nâng hay hạ. dt: thời gian từ khung trước.
  function push({ t, db, midi, key = 0, dt = step }) {
    levels[Math.round(clamp(db, -100, 0)) + 100]++;
    if (++heard % 25 === 0) findGate();
    last = Math.max(last, t);
    played.add(Math.floor(t));
    if (db > gate) loud++;
    if (heard < 25 || midi === null || db <= gate) { if (run.length && ++gap > 2) close(); return; }
    sung += dt;
    frames.push({ t, midi, key });
    if (frames.length > 40000) frames.shift();
    first ??= t;
    // Cùng một nốt khi còn quanh cao độ trung bình của vài khung vừa rồi, rung giọng không làm vỡ nốt.
    if (run.length && (Math.abs(midi - mean(run.slice(-8).map((f) => f.midi))) > 0.9 || key !== run[0].key || Math.abs(t - run.at(-1).t) > 0.5)) close();
    run.push({ t, db, midi, key, dt });
    gap = 0;
  }

  function tuneOf(harmony) {
    if (!harmony?.scale?.length) return null;
    let got = 0, luck = 0, total = 0;
    for (const n of notes) {
      const s = Math.min(harmony.scale.length - 1, Math.floor(n.t + n.length / 2)), scale = harmony.scale[s] | harmony.chord[s], chord = harmony.chord[s];
      const pitch = n.midi - n.key - harmony.tuning / 100, near = Math.round(pitch), bit = 1 << (((near % 12) + 12) % 12), w = Math.min(1, n.length);
      const close = clamp((0.5 - Math.abs(pitch - near)) / 0.25);
      got += w * close * (chord & bit ? 1 : scale & bit ? 0.9 : 0);
      let size = 0, strong = 0;
      for (let k = 0; k < 12; k++) { if (scale & (1 << k)) size++; if (chord & (1 << k)) strong++; }
      luck += (w * 0.75 * (0.9 * size + 0.1 * strong)) / 12; // hát bừa cũng trúng chừng này
      total += w;
    }
    if (!total) return 0;
    return clamp((got - luck) / (0.85 * total - luck));
  }
  // duration: bài đã chạy được bao nhiêu giây. melody: các nốt ca sĩ hát, nếu bài đã tách giọng.
  function summary(harmony = null, duration = 0, melody = null, level = 'vua', loose = false) {
    const long = notes.filter((n) => n.length >= 0.24), holds = notes.filter((n) => n.length >= 0.8), singing = first === null ? 0 : Math.max(last, first + 1) - first;
    const stable = long.reduce((a, n) => a + n.length, 0), db = long.map((n) => n.db), spread = Math.sqrt(mean(db.map((x) => (x - mean(db)) ** 2)));
    const match = melody?.length ? compare(melody.filter((n) => played.has(Math.floor(n[0]))), frames, last, level, loose) : null;
    const parts = {
      note: match && clamp((match.hit - (loose ? 0.14 : 0.1)) / (loose ? 0.62 : 0.7)), // hát bừa cũng trúng khoảng một phần mười
      tune: match ? null : tuneOf(harmony),
      steady: long.length ? 0.6 * (long.reduce((a, n) => a + n.length * clamp((0.45 - n.drift) / 0.33), 0) / stable) + 0.4 * clamp(stable / sung / 0.6) : 0,
      full: match ? clamp(match.sung / 0.85) : clamp(sung / (0.28 * share * Math.max(singing, duration * 0.6, 1))),
      hold: clamp(0.6 * clamp(holds.length / Math.max(0.5, (share * singing) / 60) / 3) + 0.2 * clamp(Math.max(0, ...holds.map((n) => n.length)) / 2) + 0.2 * clamp(holds.filter((n) => n.vibrato).length / Math.max(1, holds.length) / 0.3)),
      feel: clamp((spread - 1) / 3) * clamp((16 - spread) / 6),
    };
    const used = Object.entries(WEIGHTS).filter(([k]) => parts[k] !== null), all = used.reduce((a, [, w]) => a + w, 0);
    return { raw: (used.reduce((a, [k, w]) => a + w * parts[k], 0) / all) * clamp(parts.full / ENOUGH), parts, sung, enough: sung >= MIN_SUNG, notes: notes.length, gate, right: match?.right || 0, total: match?.total || 0, lag: match?.lag,
      leak: heard * step > 40 && loud / heard > 0.93 }; // micro kêu suốt từ đầu: nhiều khả năng đang nghe cả nhạc
  }
  return { push, summary, notes: () => notes, setShare: (x) => { share = clamp(x, 0.1, 1); } };
}

export function toScore(raw, level = 'vua') {
  const { floor, curve } = LEVELS[level] || LEVELS.vua;
  return Math.round(floor + (100 - floor) * clamp(raw) ** curve);
}

const PRAISE = { note: 'Hát rất đúng nốt', tune: 'Hát rất đúng tông', steady: 'Giữ nốt rất vững', full: 'Hát trọn vẹn cả bài', hold: 'Ngân rất đẹp', feel: 'Hát rất có cảm xúc' };
const ADVICE = { note: 'nhiều nốt còn lệch với ca sĩ, thử bật giọng ca sĩ nhỏ để nghe theo', tune: 'nhiều nốt còn lệch với nhạc, thử đổi tông cho hợp giọng', steady: 'cần giữ nốt vững hơn', full: 'còn bỏ sót nhiều câu', hold: 'nên ngân dài hơn ở cuối câu', feel: 'nên nhấn nhá to nhỏ rõ hơn' };
// tr: hàm dịch của giao diện, thiếu thì để nguyên tiếng Việt.
export function comment(parts, score, tr = (s, ...v) => (typeof s === 'string' ? s : String.raw(s, ...v))) {
  const list = Object.entries(parts).filter(([, v]) => v !== null).sort((a, b) => b[1] - a[1]), [best, high] = list[0], [worst, low] = list.at(-1);
  if (high < 0.5) return tr`Lần sau sẽ hay hơn: ${tr(ADVICE[worst])}.`;
  if (low >= 0.7 || score >= 95) return tr`${tr(PRAISE[best])}. Cả bài đều tốt!`;
  return tr`${tr(PRAISE[best])}, ${tr(ADVICE[worst])}.`;
}
