// Giai điệu mẫu: ghi lại cao độ giọng ca sĩ đã tách thành từng nốt, rồi so giọng người hát với các nốt đó.
import { detectPitch, hzToMidi, rmsDb } from './pitch.mjs';
const HOP = 0.02, SPLIT = 0.7, SHORT = 0.1;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// Việc ghi nốt chia làm ba bước để bước đo cao độ (nặng nhất) chạy được trên nhiều luồng.
const SIZE = 1024;
const at = ({ low, sr }, f) => low.subarray(Math.round(f * HOP * sr), Math.round(f * HOP * sr) + SIZE);
export function prepare(voice, rate) {
  const by = Math.max(1, Math.round(rate / 14700)), sr = rate / by, n = Math.floor(voice.length / by), low = new Float32Array(new SharedArrayBuffer(4 * n));
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < by; k++) s += voice[i * by + k]; low[i] = s / by; }
  const count = Math.max(0, Math.floor((n - SIZE) / (HOP * sr)) + 1), db = new Float32Array(count), v = { low, sr, count, db };
  for (let f = 0; f < count; f++) db[f] = rmsDb(at(v, f));
  const loud = [...db].sort((a, b) => a - b)[Math.floor(count * 0.95)] ?? -100;
  return loud < -42 ? null : { ...v, gate: Math.max(-55, loud - 28) }; // null: bài không có người hát
}
export function pitches(v, from, to) {
  const out = new Float32Array(to - from).fill(NaN);
  for (let f = from; f < to; f++) { if (v.db[f] <= v.gate) continue; const p = detectPitch(at(v, f), v.sr, 0.2); if (p) out[f - from] = hzToMidi(p.hz); }
  return out;
}
// voice: Float32Array một kênh. Trả về [[giây bắt đầu, dài bao nhiêu giây, cao độ MIDI], ...]
export function findNotes(voice, rate) { const v = prepare(voice, rate); return v ? toNotes(pitches(v, 0, v.count), v.sr) : []; }
export function toNotes(raw, sr) {
  const pitch = Array.from(raw, (x) => (Number.isNaN(x) ? null : x)), size = SIZE;
  // Khung lẻ bị nhảy quãng tám so với hai bên thì kéo về.
  const clean = pitch.map((p, f) => {
    if (p === null) return null;
    const near = pitch.slice(Math.max(0, f - 6), f + 7).filter((x) => x !== null), m = median(near);
    if (near.length < 4) return null;
    const d = Math.round((p - m) / 12) * 12;
    return Math.abs(p - d - m) < 5 ? p - d : null;
  });
  const notes = []; let run = [], from = 0, gap = 0;
  const close = () => {
    if (run.length * HOP >= SHORT) notes.push([+(from * HOP + size / sr / 2 - HOP / 2).toFixed(2), +(run.length * HOP).toFixed(2), +median(run).toFixed(2)]);
    run = []; gap = 0;
  };
  clean.forEach((p, f) => {
    if (p === null) { if (run.length && ++gap > 3) close(); return; }
    if (run.length) {
      const here = median(run.slice(-9)), next = clean.slice(f, f + 4).filter((x) => x !== null);
      if (Math.abs(p - here) > SPLIT && next.length > 2 && next.every((x) => Math.abs(x - here) > SPLIT)) close(); // sang nốt khác thật, không phải rung giọng
    }
    if (!run.length) from = f;
    while (gap > 0) { run.push(p); gap--; }
    run.push(p);
  });
  close();
  return notes;
}

const WIDE = { de: 1.1, vua: 0.8, kho: 0.55 }; // lệch bao nhiêu nửa cung vẫn còn được tính là đúng nốt
// frames: [{ t, midi, key, dt }] của người hát. Hát cao hay thấp hơn trọn quãng tám vẫn đúng.
// Trả về { hit: phần nốt hát đúng, sung: phần nốt có hát, lag: giọng tới micro trễ bao nhiêu giây }.
// loose: nốt mẫu lấy từ bản khác của bài. Mỗi đoạn được lệch một khoảng riêng, vì hai bản không trùng nhau tuyệt đối.
export function compare(notes, frames, now, level = 'vua', loose = false) {
  if (!loose) return compareAt(notes, frames, now, level, -0.12, 0.37);
  const passed = notes.filter((n) => n[0] + n[1] <= now - 0.4), out = { hit: 0, sung: 0, right: 0, total: 0 }; let all = 0, lag = 0;
  if (!passed.length) return null;
  const count = Math.max(1, Math.round(passed.length / 40));
  for (let i = 0; i < count; i++) {
    const part = passed.slice(Math.floor((i * passed.length) / count), Math.floor(((i + 1) * passed.length) / count)), w = part.reduce((s, n) => s + Math.min(1.5, n[1]), 0), r = compareAt(part, frames, now, level, -0.4, 0.65);
    all += w; lag += w * r.lag; out.hit += w * r.hit; out.sung += w * r.sung; out.right += r.right; out.total += r.total;
  }
  return { ...out, hit: out.hit / all, sung: out.sung / all, lag: +(lag / all).toFixed(2) };
}
function compareAt(notes, frames, now, level, early, late) {
  const wide = WIDE[level] || WIDE.vua, passed = notes.filter((n) => n[0] + n[1] <= now - 0.4);
  if (!passed.length) return null;
  const step = 0.04, cells = new Map();
  for (const f of frames) cells.set(Math.round(f.t / step), f); // tua lại thì lượt hát sau thay lượt trước
  let best = null;
  for (let lag = early; lag <= late; lag += 0.04) {
    let all = 0, sung = 0, hit = 0;
    const each = [];
    for (const [t, long, midi] of passed) {
      const a = Math.round((t + lag) / step), b = Math.max(a + 1, Math.round((t + long + lag) / step)); let n = 0, ok = 0;
      for (let c = a; c < b; c++) {
        const f = cells.get(c) || cells.get(c - 1);
        if (!f) continue;
        n++;
        const d = f.midi - (f.key || 0) - midi, off = Math.abs(d - 12 * Math.round(d / 12));
        ok += clamp((wide - off) / (wide * 0.4));
      }
      const w = Math.min(1.5, long), part = n / (b - a);
      all += w; sung += w * clamp(part / 0.6); hit += w * (n ? ok / n : 0) * clamp(part / 0.6);
      each.push(n && ok / n > 0.5);
    }
    if (!best || hit > best.raw) best = { raw: hit, hit: hit / all, sung: sung / all, lag: +lag.toFixed(2), right: each.filter(Boolean).length, total: each.length };
  }
  return best;
}
