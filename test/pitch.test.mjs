import test from 'node:test';
import assert from 'node:assert';
import { detectPitch, hzToMidi, noteName, rmsDb, summarize } from '../lib/pitch.mjs';
const sr = 48000;
const voice = (hz, n = 2048, noise = 0.01) => Float32Array.from({ length: n }, (_, i) => {
  let s = 0; for (let k = 1; k <= 6; k++) s += Math.sin((2 * Math.PI * hz * k * i) / sr + k) / k; return 0.2 * s + noise * (Math.random() * 2 - 1);
});
test('đo đúng cao độ giọng nam và nữ, sai dưới 10 cent', () => {
  for (const hz of [82.4, 110, 146.8, 220, 329.6, 440, 659.3, 987.8]) {
    const p = detectPitch(voice(hz), sr);
    assert.ok(p, `${hz} Hz không đo được`);
    assert.ok(Math.abs(hzToMidi(p.hz) - hzToMidi(hz)) < 0.1, `${hz} Hz đo thành ${p.hz}`);
  }
});
test('tiếng ồn và im lặng không ra cao độ', () => {
  assert.strictEqual(detectPitch(new Float32Array(2048), sr), null);
  let hits = 0;
  for (let i = 0; i < 50; i++) if (detectPitch(Float32Array.from({ length: 2048 }, () => Math.random() * 2 - 1), sr)) hits++;
  assert.ok(hits <= 2, `ồn trắng bị nhận nhầm ${hits}/50 lần`);
});
test('tên nốt và tóm tắt', () => {
  assert.strictEqual(noteName(69), 'La 4');
  assert.strictEqual(noteName(60), 'Đô 4');
  const frames = [...Array(20).fill({ db: -60, midi: null }), ...Array.from({ length: 50 }, (_, i) => ({ db: -20, midi: 69 + 0.1 * Math.sin(i) }))];
  const s = summarize(frames, -40);
  assert.strictEqual(s.longestNoteFrames, 50);
  assert.ok(s.longestNoteCents < 12 && s.voicedRatio === 1);
  assert.ok(rmsDb(new Float32Array(10)) < -100);
});
