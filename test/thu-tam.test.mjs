// Bản thu tạm: đo lại cao độ từ đầu bài để chấm bù đoạn chưa có bản đối chứng.
import test from 'node:test';
import assert from 'node:assert';
import { createTape } from '../lib/tape.mjs';
import { createScorer } from '../lib/score.mjs';
const RATE = 16000, NOTES = [60, 64, 67, 65, 62, 69], hz = (m) => 440 * 2 ** ((m - 69) / 12);
const noteAt = (t) => (t % 1 < 0.85 ? NOTES[Math.floor(t) % NOTES.length] : null); // mỗi nốt 0,85 giây rồi nghỉ
const melody = (long) => Array.from({ length: long }, (_, i) => [i, 0.85, NOTES[i % NOTES.length]]);
// Hát theo bài. song: bài đang ở giây nào, tính theo giờ thật. Mỗi gói 100 ms, giờ ghi trên gói lệch vài ms như máy thật.
function sing(tape, from, seconds, song, { shift = 0, volume = 6000 } = {}) {
  let phase = 0;
  for (let p = 0; p < seconds * 10; p++) {
    const pcm = new Int16Array(RATE / 10), start = from + p / 10;
    for (let i = 0; i < pcm.length; i++) { const m = noteAt(song(start + i / RATE)); if (m === null) continue; phase += (2 * Math.PI * hz(m + shift)) / RATE; pcm[i] = volume * (Math.sin(phase) + 0.5 * Math.sin(2 * phase)); }
    tape.add(pcm, RATE, start * 1000 + ((p * 7) % 11) - 5);
  }
}
const rest = () => Promise.resolve();
const play = (tape, from, seconds, time, more = {}) => { for (let w = 0; w < seconds; w += 0.25) tape.mark({ at: (from + w) * 1000, time: time + w * (more.rate || 1), rate: 1, key: 0, playing: true, ...more }); };
async function score(tape, long) { const s = createScorer(); let n = 0; await tape.read((f) => { s.push(f); n++; }, { rest }); return { n, ...s.summary(null, long, melody(long), 'vua', true) }; }

test('chấm được cả đoạn đầu từ bản thu', async () => {
  const tape = createTape(); play(tape, 1000, 30, 0); sing(tape, 1000, 30, (w) => w - 1000);
  const r = await score(tape, 30);
  assert.ok(Math.abs(r.n - 750) < 4, `${r.n} khung`); // không sót khung nào ở chỗ nối hai gói
  assert.ok(r.parts.note > 0.95, `đúng nốt ${r.parts.note}`); assert.ok(r.right >= 28); assert.ok(Math.abs(r.lag) < 0.09, `lệch ${r.lag}`);
  const wrong = createTape(); play(wrong, 1000, 30, 0); sing(wrong, 1000, 30, (w) => w - 1000, { shift: 3 });
  assert.ok((await score(wrong, 30)).parts.note < 0.2);
});

test('dừng giữa chừng, tua, đổi tốc độ và đổi tông vẫn khớp đúng chỗ của bài', async () => {
  const tape = createTape();
  play(tape, 0, 10, 0); sing(tape, 0, 10, (w) => w);
  tape.mark({ at: 10000, time: 10, rate: 1, key: 0, playing: false }); sing(tape, 10, 2, () => 0); // đang dừng mà vẫn hát thì không tính
  play(tape, 15, 8, 10, { rate: 1.25, key: 2 }); sing(tape, 15, 8, (w) => 10 + (w - 15) * 1.25, { shift: 2 });
  const r = await score(tape, 20);
  assert.ok(Math.abs(r.n - 450) < 6, `${r.n} khung`); assert.ok(r.parts.note > 0.9, `đúng nốt ${r.parts.note}`); assert.equal(Math.round(tape.end()), 20);
});

test('tiếng tới trong lúc đang đo vẫn được tính, và không giữ quá dài', async () => {
  const tape = createTape({ longest: 12 }); play(tape, 0, 20, 0); sing(tape, 0, 5, (w) => w);
  const seen = []; let more = false;
  await tape.read((f) => seen.push(f.t), { slice: -1, rest: async () => { if (!more) { more = true; sing(tape, 5, 15, (w) => w); } } });
  assert.ok(Math.abs(seen.at(-1) - 12) < 0.2, `tới giây ${seen.at(-1)}`); assert.ok(tape.seconds() < 12.2);
  let n = 0; await createTape().read(() => n++); assert.equal(n, 0);
});
