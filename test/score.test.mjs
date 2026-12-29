import test from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { createScorer, toScore, comment, LEVELS } from '../lib/score.mjs';
const { analyze, RATE } = createRequire(import.meta.url)('../lib/harmony.js');

// Nhạc đệm mẫu: vòng Đô, La thứ, Fa, Son, mỗi hợp âm 2 giây.
const CHORDS = [[48, 60, 64, 67], [45, 57, 60, 64], [41, 57, 60, 65], [43, 55, 59, 62]];
// over: độ mạnh của các bội âm, đàn ghi ta có nhiều.
function music(seconds, shift = 0, chords = CHORDS, over = [1, 0.4]) {
  const pcm = new Int16Array(seconds * RATE);
  for (let i = 0; i < pcm.length; i++) {
    const t = i / RATE, notes = chords[Math.floor(t / 2) % chords.length];
    let x = 0;
    for (const n of notes) { const f = 440 * 2 ** ((n + shift - 69) / 12); over.forEach((a, k) => { x += a * Math.sin(2 * Math.PI * f * (k + 1) * t); }); }
    pcm[i] = (x * 5000) / over.reduce((a, b) => a + b);
  }
  return pcm;
}
// Người hát: mỗi nốt 1 giây rồi nghỉ 0,2 giây, to nhỏ thay đổi.
function sing(off = 0, { key = 0, seconds = 48, from = 0 } = {}) {
  const s = createScorer(), melody = [64, 67, 60, 64, 65, 69, 62, 67];
  for (let t = 0; t < seconds; t += 0.04) {
    const beat = t % 1.2, n = Math.floor(t / 1.2) % 8;
    s.push(beat < 1 && t >= from ? { t, db: -22 - (n % 4) * 3, midi: melody[n] + off + key, key } : { t, db: -65, midi: null, key });
  }
  return s;
}

test('nghe nhạc ra đúng giọng và hợp âm', async () => {
  const h = await analyze(music(48));
  assert.deepStrictEqual([h.key.tonic, h.key.minor], [0, false]);
  assert.ok(Math.abs(h.tuning) < 6, `lệch chuẩn ${h.tuning}`);
  assert.strictEqual(h.scale.length, h.chord.length);
  const up = await analyze(music(48, 0.3)); // nhạc lên dây cao hơn chuẩn 30 cent
  assert.ok(Math.abs(up.tuning - 30) < 8, `lệch chuẩn ${up.tuning}`);
});

test('đàn nhiều bội âm vẫn đoán đúng giọng', async () => {
  const third = { m: 3, M: 4, 7: 4 }, chords = (list) => list.map(([r, q]) => [r - 12, r, r + third[q], r + (q === '7' ? 10 : 7)]);
  const key = async (list) => { const { key: k } = await analyze(music(48, 0, chords(list), [1, 0.8, 0.7, 0.5, 0.6, 0.3])); return `${k.tonic} ${k.minor ? 'thứ' : 'trưởng'}`; };
  assert.strictEqual(await key([[57, 'm'], [52, '7'], [50, 'm'], [57, 'm'], [55, 'M'], [48, 'M'], [52, '7'], [52, '7']]), '9 thứ');
  assert.strictEqual(await key([[60, 'M'], [55, 'M'], [57, 'm'], [52, 'm'], [53, 'M'], [60, 'M'], [53, 'M'], [55, '7']]), '0 trưởng');
});

test('hát đúng tông được điểm cao hơn hát lệch nửa cung hoặc phô', async () => {
  const h = await analyze(music(48)), score = (s) => toScore(s.summary(h, 48).raw);
  const good = score(sing()), flat = score(sing(0.5)), off = score(sing(1));
  assert.ok(good >= 85, `đúng tông ${good}`);
  assert.ok(good - flat >= 15 && good - off >= 15, `đúng ${good}, lệch 0,5: ${flat}, lệch 1: ${off}`);
  assert.strictEqual(score(sing(12)), good, 'hát cao hơn một quãng tám vẫn đúng');
  assert.strictEqual(score(sing(0, { key: 3 })), good, 'nhạc đổi tông thì người hát cũng đổi theo');
});

test('không hát thì không có điểm, hát ít thì điểm phần đủ bài thấp', () => {
  assert.strictEqual(sing(0, { from: 99 }).summary(null, 48).enough, false);
  assert.strictEqual(sing(0, { from: 43 }).summary(null, 48).enough, false);
  const late = sing(0, { from: 36 }).summary(null, 180);
  assert.ok(late.enough && late.parts.full < 0.4, `hát đủ bài ${late.parts.full}`);
  assert.strictEqual(late.parts.tune, null);
});

test('chỉ hát vài câu của bài dài thì điểm thấp hơn hẳn hát cả bài', async () => {
  const h = await analyze(music(48)), few = sing(0, { seconds: 12 }).summary(h, 240), all = sing().summary(h, 60);
  assert.ok(few.enough && toScore(few.raw) <= 70, `hát vài câu ${toScore(few.raw)}`);
  assert.ok(toScore(all.raw) >= 85, `hát cả bài ${toScore(all.raw)}`);
});

test('mức Dễ cho điểm cao hơn mức Khó, điểm luôn trong 0 đến 100', () => {
  assert.ok(toScore(0.6, 'de') > toScore(0.6, 'vua') && toScore(0.6, 'vua') > toScore(0.6, 'kho'));
  for (const l of Object.keys(LEVELS)) { assert.strictEqual(toScore(1, l), 100); assert.ok(toScore(-1, l) >= 0); assert.ok(toScore(2, l) <= 100); }
});

test('nhận xét khen phần tốt nhất và góp ý phần yếu nhất', () => {
  assert.strictEqual(comment({ tune: 0.9, steady: 0.8, full: 1, hold: 0.2, feel: 0.6 }, 80), 'Hát trọn vẹn cả bài, nên ngân dài hơn ở cuối câu.');
  assert.match(comment({ tune: null, steady: 0.2, full: 0.3, hold: 0.1, feel: 0.2 }, 45), /^Lần sau sẽ hay hơn/);
});
