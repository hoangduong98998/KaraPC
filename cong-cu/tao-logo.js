// Làm ui/logo.ico từ ui/logo.svg, chạy bằng: node cong-cu/tao-logo.js. Cỡ nhỏ dùng logo-nho.svg, vẽ to nét hơn cho rõ.
// Chỉ hiểu các hình có trong hai file đó: rect bo góc, circle, và path gồm M L H V A Z (tô kín hoặc kẻ nét đầu tròn).
const fs = require('fs'), path = require('path');
const FINE = 8; // mỗi điểm ảnh chia 8 x 8 để viền mịn

const unit = (x, y) => { const d = Math.sqrt(x * x + y * y); return [x / d, y / d]; };
// Cung tròn nhỏ hơn nửa vòng, đổi thành các đoạn thẳng ngắn.
function arc([x1, y1], [x2, y2], r, sweep) {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, half = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2) / 2, up = Math.sqrt(Math.max(0, r * r - half * half));
  const [ux, uy] = unit(x2 - x1, y2 - y1), side = sweep ? 1 : -1, cx = mx - uy * up * side, cy = my + ux * up * side;
  return Array.from({ length: 16 }, (_, i) => { const t = (i + 1) / 16, [dx, dy] = unit(x1 + (x2 - x1) * t - cx, y1 + (y2 - y1) * t - cy); return [cx + dx * r, cy + dy * r]; });
}
function points(d) {
  const t = d.match(/[a-z]|-?(?:\d+\.?\d*|\.\d+)/gi), out = []; let i = 0, c, x = 0, y = 0;
  while (i < t.length) {
    if (/[a-z]/i.test(t[i])) c = t[i++];
    const C = c.toUpperCase(), rel = c !== C, n = () => +t[i++], from = [x, y];
    if (C === 'Z') continue;
    if (!'MLHVA'.includes(C)) throw new Error('Chưa hỗ trợ lệnh ' + c);
    let r, sweep;
    if (C === 'A') { r = n(); i += 3; sweep = n(); }
    if (C !== 'V') x = n() + (rel ? x : 0);
    if (C !== 'H') y = n() + (rel ? y : 0);
    out.push(...(C === 'A' ? arc(from, [x, y], r, sweep) : [[x, y]]));
    if (c === 'm') c = 'l'; else if (c === 'M') c = 'L';
  }
  return out;
}
const nearLine = (x, y, [ax, ay], [bx, by], r) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); return (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2 <= r * r; };
const within = (x, y, p) => { let odd = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) odd = !odd; return odd; };

function read(file) {
  const svg = fs.readFileSync(file, 'utf8');
  const shapes = [...svg.matchAll(/<(rect|circle|path)\s([^>]*)\/>/g)].map(([, tag, rest]) => {
    const a = Object.fromEntries([...rest.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    const color = (a.stroke || a.fill).replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3'), rgb = [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16));
    if (tag === 'circle') return { rgb, has: (x, y) => (x - a.cx) ** 2 + (y - a.cy) ** 2 <= a.r ** 2 };
    if (tag === 'rect') { const w = +a.width, h = +a.height, r = +a.rx; return { rgb, has: (x, y) => { const dx = Math.max(r - x, x - w + r, 0), dy = Math.max(r - y, y - h + r, 0); return dx * dx + dy * dy <= r * r; } }; }
    const p = points(a.d);
    if (a.stroke) return { rgb, has: (x, y) => p.some((q, i) => i && nearLine(x, y, p[i - 1], q, a['stroke-width'] / 2)) };
    return { rgb, has: (x, y) => within(x, y, p) };
  });
  return { shapes, box: +/viewBox="0 0 (\d+)/.exec(svg)[1] };
}

// Một cỡ trong file .ico: điểm ảnh ghi từ dưới lên theo thứ tự lam, lục, đỏ, độ đặc; mặt nạ 1 bit phía sau để trống.
function draw({ shapes, box }, size) {
  const head = Buffer.alloc(40), pixels = Buffer.alloc(size * size * 4), mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size);
  head.writeUInt32LE(40, 0); head.writeInt32LE(size, 4); head.writeInt32LE(size * 2, 8); head.writeUInt16LE(1, 12); head.writeUInt16LE(32, 14); head.writeUInt32LE(pixels.length + mask.length, 20);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sum = [0, 0, 0]; let n = 0;
    for (let k = 0; k < FINE * FINE; k++) {
      const px = (x + (k % FINE + 0.5) / FINE) * box / size, py = (y + (Math.floor(k / FINE) + 0.5) / FINE) * box / size, top = shapes.findLast((s) => s.has(px, py));
      if (top) { n++; top.rgb.forEach((v, i) => { sum[i] += v; }); }
    }
    const at = ((size - 1 - y) * size + x) * 4;
    if (n) { for (let i = 0; i < 3; i++) pixels[at + i] = Math.round(sum[2 - i] / n); pixels[at + 3] = Math.round(n / (FINE * FINE) * 255); }
  }
  return Buffer.concat([head, pixels, mask]);
}

const big = read(path.join(__dirname, '../ui/logo.svg')), small = read(path.join(__dirname, 'logo-nho.svg'));
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256], images = sizes.map((s) => draw(s < 40 ? small : big, s));
const list = Buffer.alloc(6 + 16 * sizes.length); list.writeUInt16LE(1, 2); list.writeUInt16LE(sizes.length, 4);
let at = list.length;
sizes.forEach((s, i) => { const o = 6 + 16 * i; list[o] = list[o + 1] = s % 256; list.writeUInt16LE(1, o + 4); list.writeUInt16LE(32, o + 6); list.writeUInt32LE(images[i].length, o + 8); list.writeUInt32LE(at, o + 12); at += images[i].length; });
const ico = Buffer.concat([list, ...images]);
fs.writeFileSync(path.join(__dirname, '../ui/logo.ico'), ico);
console.log('ui/logo.ico', ico.length, require('crypto').createHash('sha256').update(ico).digest('hex').slice(0, 16));
