// Vẽ các họa tiết nền cho giao diện tối vào ui/nen. Chạy lại khi muốn đổi hình: node cong-cu/tao-nen.js
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '..', 'ui', 'nen'), W = 1600, H = 1000, f = (n) => +n.toFixed(1);
fs.mkdirSync(OUT, { recursive: true });
const save = (name, body) => fs.writeFileSync(path.join(OUT, name + '.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice">${body}</svg>\n`);

// Đèn sân khấu: các chùm đèn rọi từ trên xuống, loang thành vũng sáng ở sàn.
{
  const beams = [[260, 330, -12, '#ff3b2f', 0.34], [560, 640, 6, '#ffb020', 0.3], [900, 860, -5, '#ff5a3c', 0.24], [1180, 1300, 9, '#ffb020', 0.26], [1420, 1150, -4, '#e42a2a', 0.3]];
  save('den', `<defs>${beams.map(([, , , c, o], i) => `<linearGradient id="b${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset=".55" stop-color="${c}" stop-opacity="${f(o * 0.38 * 100) / 100}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient><radialGradient id="p${i}"><stop offset="0" stop-color="${c}" stop-opacity=".2"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')}<filter id="mo" x="-20%" y="-10%" width="140%" height="120%"><feGaussianBlur stdDeviation="9"/></filter></defs>`
    + beams.map(([x, to], i) => `<path filter="url(#mo)" fill="url(#b${i})" d="M${x - 12} -20H${x + 12}L${to + 150} 940H${to - 150}Z"/><ellipse cx="${to}" cy="945" rx="230" ry="60" fill="url(#p${i})"/>`).join(''));
}
// Sóng nhạc: các khuông nhạc năm dòng kẻ uốn theo sóng.
{
  const wave = (mid, high, turns, shift, gap) => Array.from({ length: 5 }, (_, k) => { const p = []; for (let x = -40; x <= W + 40; x += 40) { const t = x / W, open = 0.55 + 0.45 * Math.sin(t * Math.PI * 1.3 + shift); p.push(`${x} ${f(mid + high * Math.sin(t * Math.PI * 2 * turns + shift) + (k - 2) * gap * open)}`); } return `M${p.join('L')}`; });
  const set = (mid, high, turns, shift, gap, color, o) => `<g fill="none" stroke="${color}" stroke-opacity="${o}" stroke-width="1.6" stroke-linejoin="round">${wave(mid, high, turns, shift, gap).map((d) => `<path d="${d}"/>`).join('')}</g>`;
  save('song', set(230, 90, 0.9, 0.4, 24, '#ffb91a', 0.2) + set(560, 130, 0.75, 2.2, 30, '#7fb6ff', 0.2) + set(860, 80, 1.1, 4.1, 22, '#ff6b5c', 0.18));
}
// Trống đồng: ngôi sao 14 cánh ở giữa, các vành vạch, vòng tròn tiếp tuyến và hình thoi như trên mặt trống Đông Sơn.
{
  const cx = 1130, cy = 560, at = (r, a) => `${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`, ring = (r, w = 1.4) => `<circle cx="${cx}" cy="${cy}" r="${r}" stroke-width="${w}"/>`, round = (n, fn) => Array.from({ length: n }, (_, i) => fn((i / n) * Math.PI * 2, i)).join('');
  const star = Array.from({ length: 28 }, (_, i) => at(i % 2 ? 34 : 104, (i / 28) * Math.PI * 2)).join('L');
  const ticks = (a, b, n) => `<path stroke-width="1.4" d="${round(n, (t) => `M${at(a, t)}L${at(b, t)}`)}"/>`;
  const rounds = (r, size, n) => round(n, (t) => { const [x, y] = at(r, t).split(' '); return `<circle cx="${x}" cy="${y}" r="${size}" stroke-width="1.4"/><circle cx="${x}" cy="${y}" r="${f(size * 0.3)}" fill="#ffc861" stroke="none"/>`; });
  const saw = (a, b, n) => `<path stroke-width="1.4" d="M${Array.from({ length: n * 2 }, (_, i) => at(i % 2 ? a : b, (i / (n * 2)) * Math.PI * 2)).join('L')}Z"/>`;
  // Chim Lạc: mỏ dài, có mào, một cánh giương, đuôi dài, bay ngược chiều kim đồng hồ.
  const birds = (r, n, k) => round(n, (t) => `<use href="#chim" transform="translate(${at(r, t)}) rotate(${f((t * 180) / Math.PI + 90)}) scale(-${k} ${k})"/>`);
  save('trong', `<defs><path id="chim" stroke="none" fill="#ffc861" d="M52 -1L27 -9L14 -21L17 -9L9 -5L3 -7L-4 -21L-20 -33L-31 -31L-21 -20L-17 -7L-27 -4L-58 -13L-53 -5L-60 1L-28 2L-40 11L-35 12L-15 5Q0 7 12 1L27 -3Z"/></defs><g fill="none" stroke="#ffc861" stroke-opacity=".17" fill-opacity=".17"><path stroke-width="1.6" d="M${star}Z"/>${ring(118)}${ring(126)}${ticks(130, 152, 90)}${ring(156)}${rounds(176, 14, 40)}${ring(196)}${ring(204)}${saw(210, 238, 56)}${ring(244)}${birds(287, 16, 0.92)}${ring(330)}${ring(338)}${rounds(360, 15, 76)}${ring(382)}${ticks(388, 416, 190)}${ring(422)}${ring(432)}${saw(442, 482, 96)}${ring(492)}${birds(546, 26, 1.15)}${ring(600)}${ring(610)}${rounds(636, 17, 118)}${ring(662)}${ticks(670, 706, 280)}${ring(714, 2)}</g>`);
}
console.log(fs.readdirSync(OUT).map((n) => `${n} ${fs.statSync(path.join(OUT, n)).size}`).join('\n'));
