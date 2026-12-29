// Đọc phần chữ của video karaoke: câu nào được tô lúc nào, tô màu gì. Nhờ vậy biết lời nam, lời nữ của bài song ca.
// Chỉ tính toán trên các khung hình đã thu nhỏ, không biết gì về file hay cửa sổ.
export const FRAME = { w: 640, h: 360, fps: 5 };
const SAME = 40; // hai màu lệch dưới mức này coi như một màu, vì video nén làm màu nhòe đi
const BEFORE = 4, AFTER = 3; // chữ phải giữ nguyên màu cũ và màu mới ít nhất chừng này khung
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Đưa lần lượt từng khung RGB vào push, xong gọi end để lấy các câu: { from, to, y, x0, x1, old, now, n }
export function createLineFinder({ w, h, fps } = FRAME) {
  const n = w * h, cr = new Uint8Array(n), cg = new Uint8Array(n), cb = new Uint8Array(n), run = new Uint8Array(n);
  const or = new Uint8Array(n), og = new Uint8Array(n), ob = new Uint8Array(n), left = new Int32Array(n).fill(-99); // màu cũ, và khung cuối cùng còn màu cũ
  const found = []; let f = -1, open = [];

  function push(rgb) {
    f++;
    const hits = [];
    for (let i = 0, p = 0; i < n; i++, p += 3) {
      const r = rgb[p], g = rgb[p + 1], b = rgb[p + 2], dr = r - cr[i], dg = g - cg[i], db = b - cb[i];
      if (dr <= SAME && dr >= -SAME && dg <= SAME && dg >= -SAME && db <= SAME && db >= -SAME) {
        cr[i] += dr >> 2; cg[i] += dg >> 2; cb[i] += db >> 2;
        if (run[i] < 250) run[i]++;
        // Vừa đủ lâu để tin là màu mới. Chữ luôn sáng, cả trước và sau khi tô, nên bỏ qua chỗ tối.
        if (run[i] === AFTER && f - left[i] <= AFTER + 3) {
          const d = Math.abs(or[i] - cr[i]) + Math.abs(og[i] - cg[i]) + Math.abs(ob[i] - cb[i]);
          if (d > 110 && Math.max(or[i], og[i], ob[i]) > 125 && Math.max(cr[i], cg[i], cb[i]) > 100) hits.push(i);
        }
      } else {
        if (run[i] >= BEFORE) { or[i] = cr[i]; og[i] = cg[i]; ob[i] = cb[i]; left[i] = f - 1; }
        cr[i] = r; cg[i] = g; cb[i] = b; run[i] = 1;
      }
    }
    step((f - AFTER + 1) / fps, hits);
  }

  // Trong một khung, chữ đang tô chỉ đổi màu ở một khoảng hẹp theo bề ngang, và khoảng đó chạy dần sang phải.
  function step(t, hits) {
    const rows = new Uint32Array((h >> 2) + 2);
    for (const i of hits) rows[Math.floor(i / w) >> 2]++;
    for (let r = 0; r < rows.length; r++) {
      if (rows[r] < 2) continue;
      let end = r, sum = 0; while (end < rows.length && (rows[end] >= 2 || rows[end + 1] >= 2)) sum += rows[end++];
      const top = r * 4, low = end * 4; r = end;
      if (sum < 12 || low - top > h * 0.24) continue;
      const mine = hits.filter((i) => { const y = Math.floor(i / w); return y >= top && y < low; }), xs = mine.map((i) => i % w).sort((a, b) => a - b), at = (q) => xs[Math.floor((xs.length - 1) * q)];
      if (at(0.92) - at(0.08) > w * 0.24) continue; // cả dòng cùng đổi màu: chữ vừa hiện ra hay biến mất, không phải đang tô
      const colors = common(mine);
      if (!colors) continue;
      const y = (top + low) / 2, x = at(0.5);
      let line = null;
      for (const l of open) if (Math.abs(l.y - y) < h * 0.055 && x > l.x - w * 0.05 && x - l.x < w * 0.3 && (!line || l.to > line.to) && far(l.all.at(-1).now, colors.now) < 150) line = l;
      if (!line) open.push(line = { to: t, y, x, all: [] });
      line.to = t; line.x = x; line.all.push({ ...colors, t, x, x0: at(0.08), x1: at(0.92) });
    }
    open = open.filter((l) => { if (t - l.to <= 4) return true; close(l); return false; });
  }
  // Cặp màu cũ, mới hay gặp nhất trong các điểm vừa đổi.
  function common(list) {
    const bins = new Map();
    for (const i of list) { const k = ((or[i] >> 5) << 15) | ((og[i] >> 5) << 12) | ((ob[i] >> 5) << 9) | ((cr[i] >> 5) << 6) | ((cg[i] >> 5) << 3) | (cb[i] >> 5); let b = bins.get(k); if (!b) bins.set(k, b = [0, 0, 0, 0, 0, 0, 0]); b[0]++; b[1] += or[i]; b[2] += og[i]; b[3] += ob[i]; b[4] += cr[i]; b[5] += cg[i]; b[6] += cb[i]; }
    const best = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
    return best && { n: best[0], old: best.slice(1, 4).map((v) => v / best[0]), now: best.slice(4).map((v) => v / best[0]) };
  }
  const mix = (all, k) => { const s = all.reduce((a, c) => a + c.n, 0); return [0, 1, 2].map((i) => Math.round(all.reduce((a, c) => a + c.n * c[k][i], 0) / s)); };
  // Trong một câu, bỏ các lần đọc lạc màu rồi mới lấy trung bình.
  function settle(all) { const mid = all.reduce((a, c) => (c.n > a.n ? c : a)), near = all.filter((c) => far(c.now, mid.now) < 70 && far(c.old, mid.old) < 90); return near.length ? near : all; }
  function close(l) {
    const good = settle(l.all), n = good.reduce((a, c) => a + c.n, 0), from = good[0].t, to = good.at(-1).t; let fwd = 0, back = 0;
    good.forEach((c, i) => { const d = i ? c.x - good[i - 1].x : 0; if (d > 0) fwd += d; else back -= d; });
    if (good.length < 3 || fwd < w * 0.09 || back > fwd * 0.35 || to - from < 0.6 || n < 60) return;
    found.push({ from: +from.toFixed(2), to: +(to + 1 / fps).toFixed(2), y: Math.round((l.y / h) * 100), x0: Math.round((Math.min(...good.map((c) => c.x0)) / w) * 100), x1: Math.round((Math.max(...good.map((c) => c.x1)) / w) * 100), old: mix(good, 'old'), now: mix(good, 'now'), n });
  }
  return { push, end() { open.forEach(close); open = []; return found.sort((a, b) => a.from - b.from); } };
}

export function hue([r, g, b]) {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
  if (d < 40) return null; // trắng, xám
  const x = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round(x * 60);
}
// Quy ước quen thuộc của karaoke Việt: xanh dương là nam, hồng hoặc đỏ là nữ, các màu khác là cả hai.
export const sexOf = (color) => { const x = hue(color); return x === null ? null : x >= 168 && x < 262 ? 0 : x >= 262 || x < 14 ? 1 : 2; };

function groups(lines, k) {
  const list = [];
  for (const l of [...lines].sort((a, b) => b.n - a.n)) {
    const g = list.find((x) => far(x.color, l[k]) < 75 || (hue(x.color) !== null && hue(l[k]) !== null && Math.min(Math.abs(hue(x.color) - hue(l[k])), 360 - Math.abs(hue(x.color) - hue(l[k]))) < 14 && far(x.color, l[k]) < 130));
    if (g) g.lines.push(l); else list.push({ color: l[k], lines: [l] });
  }
  return list.sort((a, b) => b.lines.length - a.lines.length);
}
// Giữ lại các dòng đúng là chữ karaoke. Cảnh quay lia ngang cũng có lúc trông giống chữ đang tô,
// nhưng chữ thật thì cả bài dùng một kiểu màu và nằm trên vài hàng cố định.
export function lyrics(lines) {
  const kinds = [];
  for (const l of [...lines].sort((a, b) => b.n - a.n)) { const g = kinds.find((x) => far(x.old, l.old) < 60 && far(x.now, l.now) < 60); if (g) g.lines.push(l); else kinds.push({ old: l.old, now: l.now, lines: [l] }); }
  const steady = (list) => list.filter((l) => list.filter((x) => Math.abs(x.y - l.y) <= 3).length >= Math.max(3, list.length * 0.08));
  const main = kinds.map((g) => ({ ...g, lines: steady(g.lines) })).sort((a, b) => b.lines.length - a.lines.length)[0]; if (!main || main.lines.length < 5) return [];
  // Bài song ca: mỗi người một màu, thường thì màu trước hoặc sau khi tô giống nhau, không giống thì phải có nhiều câu mới tin.
  // Lời của hai người hay nằm trên hai hàng khác nhau nhưng luôn gần nhau.
  const same = kinds.filter((g) => g.lines.length >= (far(g.old, main.old) < 60 || far(g.now, main.now) < 60 ? 2 : Math.max(6, main.lines.length * 0.25)) && g.lines.every((l) => g.now === main.now || main.lines.some((x) => Math.abs(x.y - l.y) <= 20)));
  const kept = steady(same.flatMap((g) => g.lines)).sort((a, b) => a.from - b.from);
  return kept.length >= 8 ? kept : [];
}
// Ai hát câu nào. who: 0 lời nam, 1 lời nữ, 2 cả hai. Trả về { kind: 'song ca' | 'một giọng' | 'không rõ', lines, sure, colors }
const VIVID = 60; // chữ của từng người luôn là màu tươi. Màu nâu, xám là hình nền đọc nhầm
export function whoSings(found, duet = false) {
  let lines = lyrics(found);
  // Nền sáng màu làm mất nhiều câu: tên video đã ghi là song ca thì dùng cả những câu chưa chắc, và chỉ tin khi thấy đủ hai người.
  if (duet && !lines.length && found.length >= 8) { const r = split(found); if (r?.sure) return { ...r, sure: false }; }
  if (!lines.length) return { kind: 'không rõ', lines: [], sure: false, colors: [] };
  return split(lines) || { kind: 'một giọng', lines: lines.map(({ from, to }) => ({ from, to, who: 0 })), sure: true, colors: [] };
}
// Chia câu theo màu. Trả về null khi chỉ có một màu.
function split(lines) {
  for (const k of ['now', 'old']) {
    const all = groups(lines, k), big = all.filter((g) => Math.max(...g.color) - Math.min(...g.color) >= VIVID && g.lines.length >= Math.max(2, lines.length * 0.08)).slice(0, 3);
    if (big.length < 2) continue;
    const sex = big.map((g) => sexOf(g.color)); let sure = sex.includes(0) && sex.includes(1);
    if (big.length === 2) { if (sex[0] === sex[1] || sex.some((s) => s === null || s === 2)) { const i = sex.findIndex((s) => s === 0 || s === 1); if (i >= 0 && sex[0] !== sex[1]) sex[1 - i] = 1 - sex[i]; else { sex[0] = 0; sex[1] = 1; } } }
    else {
      // Ba màu: hai màu của hai người, màu còn lại là đoạn hát chung.
      const used = []; sex.forEach((s, i) => { if ((s === 0 || s === 1) && !used.includes(s)) used.push(s); else sex[i] = null; });
      sex.forEach((s, i) => { if (s === null) { const free = [0, 1].find((x) => !used.includes(x)); if (free !== undefined) { used.push(free); sex[i] = free; sure = false; } else sex[i] = 2; } });
    }
    const out = lines.map((l) => { let best = null; big.forEach((g, i) => { const d = far(g.color, l[k]); if (!best || d < best.d) best = { d, who: sex[i] }; }); return { from: l.from, to: l.to, who: best.who, d: best.d }; }).filter((l) => l.d < 140).map(({ d, ...l }) => l);
    return { kind: 'song ca', lines: out, sure, colors: big.map((g, i) => ({ color: g.color, who: sex[i], n: g.lines.length })) };
  }
  return null;
}
