// Bản thu tạm giọng người hát của một lượt hát, chỉ nằm trong bộ nhớ. Bài karaoke mà chưa có bản đối chứng thì thu từ giây đầu,
// có bản đối chứng rồi thì đo lại cả đoạn đã hát từ bản thu này. Lúc máy bận tìm và tách giọng, giọng hát vẫn được giữ đủ, không sót khung nào.
import { detectPitch, hzToMidi, rmsDb } from './pitch.mjs';
const HOP = 0.04, WINDOW = 2048 / 48000, LOOSE = 60; // khung đo giống lúc chấm trực tiếp. LOOSE: hai gói lệch nhau quá chừng này (ms) là có đoạn bị ngắt
const breathe = () => new Promise((ok) => setTimeout(ok));

export function createTape({ longest = 15 * 60 } = {}) {
  const parts = [], marks = []; let long = 0;
  return {
    // pcm: Int16Array một kênh. at: mẫu đầu tiên được thu lúc nào (ms).
    add(pcm, rate, at) { if (!pcm.length || long > longest) return; long += pcm.length / rate; parts.push({ pcm, rate, at }); },
    // Lúc `at` bài đang ở giây `time`, chạy nhanh `rate` lần, nhạc nâng `key` nửa cung.
    mark(m) { marks.push(m); },
    seconds: () => long,
    end: () => marks.at(-1)?.time || 0,
    // Đo cao độ từ đầu tới chỗ vừa thu, đưa từng khung cho `each`. Làm từng lát ngắn (ms) để giao diện không bị khựng.
    async read(each, { slice = 8, rest = breathe } = {}) {
      let m = 0, tail = new Int16Array(0), start = 0, count = 0, began = performance.now();
      for (let i = 0; i < parts.length; i++) {
        const { pcm, rate, at } = parts[i], size = Math.round(WINDOW * rate), hop = Math.round(HOP * rate), joined = tail.length && Math.abs(start + (tail.length / rate) * 1000 - at) < LOOSE;
        const all = joined ? new Int16Array(tail.length + pcm.length) : pcm, buf = new Float32Array(size); let k = 0;
        if (joined) { all.set(tail); all.set(pcm, tail.length); } else start = at;
        for (; k + size <= all.length; k += hop) {
          const heard = start + ((k + size) / rate) * 1000;
          while (m + 1 < marks.length && marks[m + 1].at <= heard) m++;
          const now = marks[m]; if (!now || now.at > heard || !now.playing) continue;
          for (let j = 0; j < size; j++) buf[j] = all[k + j] / 32768;
          const db = rmsDb(buf), p = db > -65 ? detectPitch(buf, rate) : null;
          each({ t: now.time + ((heard - now.at) / 1000) * now.rate, db, midi: p ? hzToMidi(p.hz) : null, key: now.key, dt: HOP }); count++;
          if (performance.now() - began > slice) { await rest(); began = performance.now(); }
        }
        tail = all.slice(Math.min(k, all.length)); start += (Math.min(k, all.length) / rate) * 1000;
      }
      return count;
    },
  };
}
