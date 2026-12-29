import test from 'node:test';
import assert from 'node:assert';
import { findNotes, compare } from '../lib/melody.mjs';
import { separate, createFft, createJoiner, cut } from '../lib/separate.mjs';
import { createScorer, toScore } from '../lib/score.mjs';

const RATE = 44100, TUNE = [[0.5, 0.5, 60], [1, 0.5, 62], [1.5, 1, 64], [3, 0.4, 67], [3.4, 0.6, 65], [4.5, 1.2, 60]];
function sing(tune, seconds) {
  const x = new Float32Array(RATE * seconds);
  for (const [t, long, midi] of tune) { let p = 0; for (let i = 0; i < long * RATE; i++) { const s = i / RATE; p += (440 * 2 ** ((midi - 69 + 0.2 * Math.sin(s * 35)) / 12)) / RATE; let v = 0; for (let h = 1; h < 8; h++) v += Math.sin(2 * Math.PI * h * p) / h; x[Math.round(t * RATE) + i] = 0.12 * v * Math.min(1, s * 30, (long - s) * 30); } }
  return x;
}

test('ghi lại đúng các nốt đã hát, kể cả khi rung giọng', () => {
  const found = findNotes(sing(TUNE, 7), RATE);
  assert.equal(found.length, TUNE.length);
  found.forEach(([t, long, midi], i) => { assert.ok(Math.abs(t - TUNE[i][0]) < 0.08, `bắt đầu ${t}`); assert.ok(Math.abs(long - TUNE[i][1]) < 0.12, `dài ${long}`); assert.ok(Math.abs(midi - TUNE[i][2]) < 0.2, `cao độ ${midi}`); });
  assert.deepEqual(findNotes(new Float32Array(RATE * 3), RATE), []);
});

const LONG = Array.from({ length: 60 }, (_, i) => [2 + i, 0.8, 58 + ((i * 5) % 12)]);
function scoreOf(change, { from = 0, to = 65 } = {}) {
  const s = createScorer();
  for (let t = from; t < to; t += 0.04) { const n = LONG.find(([a, long]) => t >= a && t < a + long); s.push(change({ t: t + 0.12, db: n ? -20 + (n[2] % 5) : -70, midi: n ? n[2] : null }, t)); }
  return s.summary(null, to, LONG, 'vua');
}
test('chấm từng nốt: đúng thì cao, lệch thì thấp, quãng tám và đổi tông không bị trừ', () => {
  const right = scoreOf((f) => f), wrong = scoreOf((f) => ({ ...f, midi: f.midi && f.midi + 3 })), low = scoreOf((f) => ({ ...f, midi: f.midi && f.midi - 12 })), key = scoreOf((f) => ({ ...f, midi: f.midi && f.midi - 2, key: -2 }));
  assert.ok(right.parts.note > 0.95 && right.right >= 58 && right.parts.tune === null, JSON.stringify(right));
  assert.ok(low.parts.note > 0.95 && key.parts.note > 0.95);
  assert.ok(wrong.parts.note < 0.05);
  assert.ok(toScore(right.raw) - toScore(wrong.raw) > 25);
  const jumped = scoreOf((f) => f, { from: 40 }); // tua bỏ 40 giây đầu
  assert.ok(jumped.parts.note > 0.9 && jumped.total < 30, JSON.stringify(jumped));
  assert.equal(compare([], [], 10), null);
});

test('tách rồi ghép lại không làm hỏng tiếng', async () => {
  const n = RATE * 19, mix = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) { mix[2 * i] = 0.3 * Math.sin(i * 0.05); mix[2 * i + 1] = 0.2 * Math.sin(i * 0.11 + 1); }
  const r = await separate(mix, async (x) => x, { model: { fft: 6144, bins: 3072, frames: 256, hop: 1024, gain: 1 } });
  let wrong = 0, all = 0; for (let i = 6000; i < 2 * n - 6000; i++) { wrong += r.voice[i] ** 2; all += mix[i] ** 2; }
  assert.ok(10 * Math.log10(wrong / all) < -40, `${10 * Math.log10(wrong / all)} dB`);
  const fft = createFft(12), re = Float64Array.from({ length: 12 }, (_, i) => i), im = new Float64Array(12); fft(re, im); assert.ok(Math.abs(re[0] - 66) < 1e-9);
});

test('làm phần giữa bài trước thì đoạn báo xong luôn đủ hai bên', () => {
  const total = 1000000, plan = cut(total), join = createJoiner(total, plan), one = new Float32Array(2 * plan.core).fill(1), seen = new Uint8Array(total);
  for (const p of [2, 3, 0, 1, ...Array.from({ length: plan.parts - 4 }, (_, i) => i + 4)]) { const [a, b] = join.add(p, one); for (let i = a; i < b; i++) { assert.ok(Math.abs(join.sum[2 * i] - 1) < 1e-4, `mẫu ${i}`); seen[i] = 1; } }
  assert.ok(seen.every(Boolean));
});
