// Khớp hai bản của cùng một bài (bản karaoke và bản có ca sĩ, hoặc bản song ca) theo phần nhạc.
// Hai bản có thể khác tông, khác tốc độ, thêm bớt đoạn. Chỉ tính toán, không biết gì về file.
const SMOOTH = 3, SLIP = 0.12, LOST = 0.28; // LOST: đoạn không giống chỗ nào thì coi như không khớp
// Giá của mỗi kiểu lệch nhau: HOLD là bản này có thêm một đoạn dạo (bản kia đứng chờ), JUMP là bỏ qua một đoạn của bản kia, BACK là quay lại đoạn trước.
// Quay lại đắt nhất, vì hai bản thường hát theo cùng thứ tự, còn các đoạn của một bài thì hay giống hợp âm nhau.
const HOLD = 4, JUMP = 12, BACK = 20, WEIGHT = 0.1;
const STIFF = { jump: 25, back: 50 }; // ít chịu nhảy đoạn: hợp với bản có cùng bố cục nhưng phần đệm khác nhiều
const cell = (map, i) => map[i] ?? -1;

// chroma: [[12 số], ...] mỗi khung. Làm mượt, trừ trung bình rồi đưa về cùng độ dài.
function shape(chroma, smooth) {
  const n = chroma.length, out = new Float32Array(n * 12);
  for (let i = 0; i < n; i++) {
    let m = 0, len = 0;
    for (let k = 0; k < 12; k++) { let s = 0; for (let j = Math.max(0, i - smooth); j <= Math.min(n - 1, i + smooth); j++) s += Math.sqrt(chroma[j][k]); out[i * 12 + k] = s; m += s / 12; }
    for (let k = 0; k < 12; k++) { out[i * 12 + k] -= m; len += out[i * 12 + k] ** 2; }
    len = Math.sqrt(len) || 1; for (let k = 0; k < 12; k++) out[i * 12 + k] /= len;
  }
  return out;
}
const turned = (v, by) => { const out = new Float32Array(v.length); for (let i = 0; i < v.length; i += 12) for (let k = 0; k < 12; k++) out[i + ((k + by) % 12)] = v[i + k]; return out; };

// voice: { here, there, weight } cho biết lúc nào có người hát ở mỗi bản. Các đoạn hay giống hợp âm nhau, nên lúc hát, lúc nghỉ giúp phân biệt chúng.
function path(a, b, { hold, jump, back, lost, voice }) {
  const n = a.length / 12, m = b.length / 12, from = new Int16Array(n * m * 2), sim = new Float32Array(n * m); // ô j: đang khớp với khung j, ô m + j: đang đứng chờ ở khung j
  let prev = new Float32Array(m * 2), now = new Float32Array(m * 2);
  for (let i = 0; i < n; i++) {
    let top = 0, ahead = -1; for (let j = 1; j < m * 2; j++) if (prev[j] > prev[top]) top = j;
    for (let j = 0; j < m; j++) {
      let s = 0; for (let k = 0; k < 12; k++) s += a[i * 12 + k] * b[j * 12 + k];
      sim[i * m + j] = s;
      if (voice) s += voice.here[i] * voice.there[j] * voice.weight;
      let best = prev[top] - back, at = top;
      const take = (k, cost) => { if (prev[k] - cost > best) { best = prev[k] - cost; at = k; } };
      if (ahead >= 0) take(ahead, jump);
      take(m + j, hold);
      if (j > 1) take(j - 2, SLIP);
      take(j, SLIP);
      if (j > 0 && prev[j - 1] >= best) { best = prev[j - 1]; at = j - 1; }
      now[j] = best + s; from[(i * m) * 2 + j] = at;
      const stay = prev[m + j], stop = prev[j] - hold;
      now[m + j] = Math.max(stay, stop) + lost; from[(i * m) * 2 + m + j] = stay >= stop ? m + j : j;
      if (ahead < 0 || prev[j] > prev[ahead]) ahead = j;
      if (prev[m + j] > prev[ahead]) ahead = m + j;
    }
    [prev, now] = [now, prev];
  }
  let j = 0; for (let k = 1; k < m * 2; k++) if (prev[k] > prev[j]) j = k;
  const total = prev[j] / n, map = new Array(n);
  for (let i = n - 1; i >= 0; i--) { map[i] = j >= m ? -1 : j; j = from[(i * m) * 2 + j]; }
  let s = 0, c = 0; const near = new Float32Array(n); map.forEach((x, i) => { if (x >= 0) { near[i] = sim[i * m + x]; s += near[i]; c++; } });
  return { total, map, near, like: c ? s / c : 0 };
}

// here: bản đang hát, there: bản tìm được. Mỗi bản là { chroma, tuning, step } với step là số giây mỗi khung.
// Trả về { shift, like, cover, pieces }: shift là số nửa cung cần cộng vào nốt của bản kia, pieces là các đoạn khớp liền mạch.
// lines, notes: các câu chữ của bản đang hát và nốt ca sĩ của bản kia, nếu đã có.
export function align(here, there, { hold = HOLD, jump = JUMP, back = BACK, lost = LOST, smooth = SMOOTH, lines = null, notes = null, weight = WEIGHT } = {}) {
  const a = shape(here.chroma, smooth), b = shape(there.chroma, smooth), n = a.length / 12;
  const voice = lines?.length && notes?.length ? { here: when(lines.map((l) => [l.from, l.to]), n, here.step), there: when(phrases(notes), b.length / 12, there.step), weight } : null;
  // Chọn trước vài tông hợp nhất theo toàn bài cho nhanh.
  const sum = (v) => { const s = new Float64Array(12); for (let i = 0; i < v.length; i++) s[i % 12] += v[i]; return s; }, sa = sum(a), sb = sum(b);
  const keys = Array.from({ length: 12 }, (_, by) => [by, sa.reduce((s, x, k) => s + x * sb[(k - by + 12) % 12], 0)]).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([by]) => by);
  const tries = keys.map((by) => ({ by, ...path(a, turned(b, by), { hold, jump, back, lost, voice }) })).sort((x, y) => y.total - x.total), best = tries[0];
  const pieces = []; let cur = null;
  for (let i = 0; i <= n; i++) {
    const j = i < n ? cell(best.map, i) : -1;
    if (cur && (j < 0 || j < cur.j1 || j > cur.j1 + 3)) { pieces.push(cur); cur = null; }
    if (j < 0) continue;
    if (!cur) cur = { i0: i, j0: j, pts: [] };
    cur.i1 = i; cur.j1 = j; cur.pts.push(j);
  }
  // Đoạn ngắn hoặc chỉ hơi giống (thường là đoạn dạo riêng của từng bản) thì bỏ, để nốt của chỗ khác không rơi vào đó.
  const alike = (p) => { let s = 0; for (let i = p.i0; i <= p.i1; i++) s += best.near[i]; return s / (p.i1 - p.i0 + 1); };
  const kept = pieces.filter((p) => (p.i1 - p.i0) * here.step >= 6 && alike(p) >= best.like * 0.75), common = median(kept.flatMap((p) => slopesOf(p.pts, 0, p.pts.length - 1)));
  const long = kept.map((p) => straighten(p, here, there, best.by, common));
  return { shift: (best.by > 6 ? best.by - 12 : best.by) + (here.tuning - there.tuning) / 100, like: +best.like.toFixed(3), margin: +(best.total - (tries.find((t) => t !== best)?.total ?? 0)).toFixed(3), cover: +(long.reduce((s, p) => s + p.to - p.from, 0) / (n * here.step)).toFixed(3), pieces: long };
}
// Lúc hợp âm ngân dài thì khung nào cũng giống nhau nên đường khớp lệch được nửa giây.
// Hai bản thu gần như luôn chênh nhau một tốc độ cố định, nên kẻ đường thẳng, rồi dò lại cho các nốt mới bật lên trùng nhau.
function starts({ chroma }) {
  const n = chroma.length, out = new Float32Array(n * 12);
  for (let i = 1; i < n; i++) { let len = 0; for (let k = 0; k < 12; k++) { const d = Math.max(0, Math.sqrt(chroma[i][k]) - Math.sqrt(chroma[i - 1][k])); out[i * 12 + k] = d; len += d; } if (len < 0.5) out.fill(0, i * 12, i * 12 + 12); }
  return out;
}
const median = (v) => v.sort((x, y) => x - y)[v.length >> 1];
function slopesOf(pts, lo, hi) { const far = Math.floor((hi - lo) / 2), out = []; for (let i = lo; i + far <= hi; i++) out.push((pts[i + far] - pts[i]) / far); return out; }
function straighten(p, here, there, by, common) {
  const a = here.starts ||= starts(here), b = there.starts ||= starts(there), n = p.pts.length, m = b.length / 12, sa = here.step, sb = there.step;
  const LONG = Math.round(24 / sa), count = Math.max(1, Math.round(n / LONG)), pts = [];
  for (let c = 0; c < count; c++) {
    const lo = Math.floor((c * n) / count), hi = Math.floor(((c + 1) * n) / count) - 1; if (hi - lo < 8) continue;
    const center = (lo + hi) / 2; let top = null;
    // Lấy số đứng giữa nên vài khung lạc không kéo lệch được. Ưu tiên tốc độ chung của cả bài.
    for (const slope of [common, median(slopesOf(p.pts, lo, hi))]) {
      const y0 = median(Array.from({ length: hi - lo + 1 }, (_, i) => p.pts[lo + i] - slope * (lo + i))) + slope * center;
      for (let ds = -8; ds <= 8; ds++) for (let d = -5; d <= 5; d += 0.25) {
        const k = slope * (1 + ds * 0.0025), z = y0 + d - k * center; let s = 0;
        for (let i = lo; i <= hi; i++) {
          const y = z + k * i, j = Math.floor(y), f = y - j; if (j < 0 || j + 1 >= m) continue;
          for (let q = 0; q < 12; q++) { const w = a[(p.i0 + i) * 12 + q]; if (w) { const o = (q - by + 12) % 12; s += w * (b[j * 12 + o] * (1 - f) + b[j * 12 + 12 + o] * f); } }
        }
        s *= (slope === common ? 1.06 : 1) - Math.abs(ds) * 0.002 - Math.abs(d) * 0.004;
        if (!top || s > top.s) top = { s, slope: k, base: z };
      }
    }
    pts.push([+((p.i0 + lo) * sa).toFixed(3), +((top.base + top.slope * lo) * sb).toFixed(3)], [+((p.i0 + hi + (c < count - 1 ? 0.9 : 1)) * sa).toFixed(3), +((top.base + top.slope * (hi + (c < count - 1 ? 0.9 : 1))) * sb).toFixed(3)]);
  }
  for (let i = 1; i < pts.length; i++) if (pts[i][1] <= pts[i - 1][1]) pts[i][1] = pts[i - 1][1] + 0.001;
  return { from: p.i0 * sa, to: (p.i1 + 1) * sa, pts };
}
// Nối các nốt sát nhau thành từng câu: [từ, đến].
const phrases = (notes) => notes.map(([t, long], i) => { const next = notes[i + 1]?.[0] ?? 0, stop = t + long; return [t, next > t && next - stop < 0.5 ? next : stop]; });
// Mỗi khung có hát hay không, đưa về trung bình 0 để bài hát nhiều hay ít đều như nhau.
function when(spans, n, step) {
  const v = new Float32Array(n); for (const [from, to] of spans) for (let i = Math.max(0, Math.round(from / step)); i < Math.min(n, Math.round(to / step)); i++) v[i] = 1;
  const p = v.reduce((s, x) => s + x, 0) / n, d = Math.sqrt(p * (1 - p)) || 1; return v.map((x) => (x - p) / d);
}
// Đổi một thời điểm của bản kia sang bản đang hát. Đoạn lặp lại thì có nhiều kết quả.
export function toHere(pieces, t) {
  const out = [];
  for (const { pts } of pieces) for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    if (y1 > y0 && t >= y0 && t < y1) { out.push(x0 + ((t - y0) / (y1 - y0)) * (x1 - x0)); break; }
  }
  return out;
}
// Ngược lại: giây này của bản đang hát nằm ở giây nào của bản kia. Rơi vào đoạn không khớp thì lấy đoạn khớp kế tiếp.
export function toThere(pieces, x) {
  for (const { pts } of [...pieces].sort((a, b) => a.from - b.from)) {
    if (x < pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; if (x >= x0 && x < x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0); }
  }
  return 0;
}
export function moveNotes(notes, { pieces, shift }) {
  return notes.flatMap(([t, long, midi]) => toHere(pieces, t).map((x) => [+x.toFixed(2), long, +(midi + shift).toFixed(2)])).sort((a, b) => a[0] - b[0]);
}
export function moveLines(lines, { pieces }) {
  return lines.flatMap((l) => { const mid = (l.from + l.to) / 2; return toHere(pieces, mid).map((x) => ({ ...l, from: +(x - (mid - l.from)).toFixed(2), to: +(x + (l.to - mid)).toFixed(2) })); }).sort((a, b) => a.from - b.from);
}
// Ca sĩ của bản kia có hát đúng lúc chữ của bản này được tô không: 1 là trùng khít, quanh 0 là không liên quan.
// Đây là cách kiểm lại độc lập với phần nhạc. lines: các câu đọc từ hình, notes: nốt đã đổi về giờ của bản này.
export function fit(lines, notes, by = 0) {
  const STEP = 0.2, end = Math.max(lines.at(-1)?.to ?? 0, notes.at(-1)?.[0] ?? 0) + 5, n = Math.ceil(end / STEP), a = new Uint8Array(n), b = new Uint8Array(n);
  const fill = (v, from, to) => { for (let i = Math.max(0, Math.round(from / STEP)); i < Math.min(n, Math.round(to / STEP)); i++) v[i] = 1; };
  for (const l of lines) fill(a, l.from, l.to);
  for (const [from, to] of phrases(notes)) fill(b, from + by, to + by);
  let x = 0, y = 0, both = 0; for (let i = 0; i < n; i++) { x += a[i]; y += b[i]; both += a[i] & b[i]; }
  return x && y && x < n && y < n ? +((both / n - (x / n) * (y / n)) / Math.sqrt((x / n) * (1 - x / n) * (y / n) * (1 - y / n))).toFixed(3) : 0;
}
// Khớp kỹ khi đã biết lúc nào có chữ và lúc nào ca sĩ hát. right: mức trùng khi mới chỉ khớp theo nhạc, nên dùng được để biết có đúng bài không.
export function follow(here, there, lines, notes) {
  const how = (o) => { const m = align(here, there, o); return { o, m, right: fit(lines, moveNotes(notes, m)) }; };
  const best = [how({}), how(STIFF)].sort((a, b) => b.right - a.right)[0], near = how({ ...best.o, lines, notes });
  return { ...best.m, ...(near.right >= best.right ? { shift: near.m.shift, cover: near.m.cover, pieces: near.m.pieces } : {}), right: best.right };
}
