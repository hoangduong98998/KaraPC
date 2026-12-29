// Đo độ to của một bài và tính mức hạ để các bài phát to bằng nhau. Chỉ hạ bài to, không nâng bài nhỏ, nên không bao giờ làm rè tiếng.
const GOAL = -16, FLOOR = 0.25;
// pcm: Int16Array một kênh. Trả về độ to trung bình (dB) của các đoạn có nhạc, bỏ qua đoạn im và đoạn rất nhỏ.
function measure(pcm, rate) {
  const size = Math.round(rate * 0.4), blocks = []; let low = 0;
  const pull = 1 - Math.exp((-2 * Math.PI * 90) / rate); // bớt tiếng trầm dưới 90 Hz vì tai nghe nhỏ hơn máy đo
  for (let at = 0; at + size <= pcm.length; at += size) {
    let sum = 0;
    for (let i = at; i < at + size; i++) { const x = pcm[i] / 32768; low += pull * (x - low); sum += (x - low) ** 2; }
    blocks.push(sum / size);
  }
  const db = (x) => 10 * Math.log10(x + 1e-12), mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const heard = blocks.filter((x) => db(x) > -60);
  if (heard.length < 5) return null;
  const line = db(mean(heard)) - 10;
  return +db(mean(heard.filter((x) => db(x) > line))).toFixed(1);
}
const gainFor = (loud) => (Number.isFinite(loud) ? +Math.max(FLOOR, Math.min(1, 10 ** ((GOAL - loud) / 20))).toFixed(3) : 1);
module.exports = { measure, gainFor, GOAL };
