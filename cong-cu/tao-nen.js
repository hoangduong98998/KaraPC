// Vẽ các họa tiết nền cho giao diện tối và sáng vào ui/nen. Chạy lại khi muốn đổi hình: node cong-cu/tao-nen.js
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
// Trống đồng (trong.webp) lấy từ hình có sẵn, xem trong-dong.py.
// ---------- Giao diện sáng ----------
let seed = 7; const rnd = (lo = 0, hi = 1) => { seed = (seed * 16807) % 2147483647; return lo + ((seed - 1) / 2147483646) * (hi - lo); }; // ngẫu nhiên cố định, vẽ lại vẫn ra đúng hình cũ
// Giấy dó: các sợi vỏ cây li ti nằm lẫn trong mặt giấy.
{
  const fibre = () => { const x = rnd(0, W), y = rnd(0, H), a = rnd(0, Math.PI * 2), l = rnd(14, 74), b = rnd(-14, 14); return `M${f(x)} ${f(y)}q${f((Math.cos(a) * l) / 2 - Math.sin(a) * b)} ${f((Math.sin(a) * l) / 2 + Math.cos(a) * b)} ${f(Math.cos(a) * l)} ${f(Math.sin(a) * l)}`; };
  const set = (n, w, c, o) => `<path fill="none" stroke="${c}" stroke-opacity="${o}" stroke-width="${w}" stroke-linecap="round" d="${Array.from({ length: n }, fibre).join('')}"/>`;
  save('giay', set(150, 1, '#8a6a3c', 0.22) + set(70, 1.7, '#a98652', 0.2) + set(24, 2.6, '#6f5330', 0.13) + `<g fill="#7a5c33" fill-opacity=".22">${Array.from({ length: 70 }, () => `<circle cx="${f(rnd(0, W))}" cy="${f(rnd(0, H))}" r="${f(rnd(0.8, 2.4))}"/>`).join('')}</g>`);
}
// Gạch bông: một viên gạch hoa của nhà xưa, trải kín nền.
{
  const s = 132, m = s / 2, petal = (r, l, w) => Array.from({ length: 8 }, (_, i) => `<path transform="rotate(${i * 45} ${m} ${m})" d="M${m} ${m - r}q${w} ${-l * 0.5} 0 ${-l}q${-w} ${l * 0.5} 0 ${l}Z"/>`).join('');
  const corner = [[0, 0], [s, 0], [s, s], [0, s]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="40" fill="none" stroke="#2f6f73" stroke-width="5"/><circle cx="${x}" cy="${y}" r="27" fill="#c9663f"/><circle cx="${x}" cy="${y}" r="14" fill="#f3ede1"/>`).join('');
  fs.writeFileSync(path.join(OUT, 'gach.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" width="${s}" height="${s}"><g opacity=".12">${corner}<g fill="#2f6f73">${petal(10, 40, 17)}</g><circle cx="${m}" cy="${m}" r="9" fill="#c9663f"/><path d="M0 0H${s}V${s}H0Z" fill="none" stroke="#8c8371" stroke-width="1.5"/></g></svg>\n`);
}
// Khuông nhạc: ba khuông năm dòng kẻ lượn nhẹ, có nốt nhạc nằm trên dòng.
{
  const mid = (y, high, turns, shift) => (x) => y + high * Math.sin((x / W) * Math.PI * 2 * turns + shift);
  const staff = (y, high, turns, shift, gap, c) => {
    const at = mid(y, high, turns, shift), line = (k) => { const p = []; for (let x = -40; x <= W + 40; x += 40) p.push(`${x} ${f(at(x) + k * gap)}`); return `<path d="M${p.join('L')}"/>`; };
    const notes = Array.from({ length: 13 }, (_, i) => { const x = 70 + i * 122 + rnd(-26, 26), k = Math.round(rnd(-2, 2)), cy = at(x) + k * gap, up = k >= 0 ? -1 : 1, sx = x + (up < 0 ? 8.5 : -8.5), tail = i % 3 === 1 ? `<path fill="none" stroke-width="3.4" d="M${f(sx)} ${f(cy + up * 52)}q${up < 0 ? 16 : 14} ${-up * 12} 11 ${-up * 30}"/>` : ''; return `<ellipse transform="rotate(-22 ${f(x)} ${f(cy)})" cx="${f(x)}" cy="${f(cy)}" rx="9.5" ry="6.8" fill="${c}" stroke="none"/><path stroke-width="2.6" d="M${f(sx)} ${f(cy)}V${f(cy + up * 52)}"/>${tail}`; }).join('');
    return `<g fill="none" stroke="${c}" stroke-width="1.5" stroke-linecap="round">${[-2, -1, 0, 1, 2].map(line).join('')}${notes}</g>`;
  };
  save('khuong', `<g opacity=".24">${staff(200, 46, 0.8, 0.3, 17, '#b3432f')}${staff(520, 60, 0.7, 2.4, 19, '#2b5f8a')}${staff(840, 40, 0.9, 4.2, 17, '#8a6412')}</g>`);
}
// Hoa mai: hai cành mai vàng vươn từ góc vào, vài cánh rơi.
{
  const shape = `<g id="hoa">${Array.from({ length: 5 }, (_, i) => `<path transform="rotate(${i * 72})" fill="#f4bd2c" d="M0 -2C-13 -8 -12 -24 0 -23C12 -24 13 -8 0 -2Z"/>`).join('')}<circle r="4.6" fill="#d98a12"/>${Array.from({ length: 8 }, (_, i) => `<path transform="rotate(${i * 45})" stroke="#c9780c" stroke-width="1" d="M0 -4V-10"/>`).join('')}</g>`, flower = (x, y, r, turn) => `<use href="#hoa" transform="translate(${f(x)} ${f(y)}) rotate(${f(turn)}) scale(${f(r / 20 * 10) / 10})"/>`;
  const bud = (x, y, r) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="#f0c95a"/>`;
  const branch = (x, y, a, long, thick, deep) => {
    let s = '', px = x, py = y; const steps = Math.max(3, Math.round(long / 70));
    for (let i = 0; i < steps; i++) {
      a += rnd(-0.26, 0.26); const l = long / steps, nx = px + Math.cos(a) * l, ny = py + Math.sin(a) * l, w = thick * (1 - (i / steps) * 0.7);
      s += `<path fill="none" stroke="#7b5a3a" stroke-width="${f(w)}" stroke-linecap="round" d="M${f(px)} ${f(py)}Q${f((px + nx) / 2 + rnd(-9, 9))} ${f((py + ny) / 2 + rnd(-9, 9))} ${f(nx)} ${f(ny)}"/>`;
      if (deep && i) s += branch(nx, ny, a + (i % 2 ? 1 : -1) * rnd(0.5, 0.95), long * rnd(0.3, 0.46), w * 0.62, deep - 1);
      if (rnd() < (deep ? 0.4 : 0.62)) s += rnd() < 0.6 ? flower(nx + rnd(-9, 9), ny + rnd(-9, 9), rnd(15, 25), rnd(0, 72)) : bud(nx, ny, rnd(4, 7));
      px = nx; py = ny;
    }
    return s;
  };
  const fall = Array.from({ length: 16 }, () => `<path transform="translate(${f(rnd(120, 1500))} ${f(rnd(160, 960))}) rotate(${f(rnd(0, 360))}) scale(${f(rnd(0.5, 0.85))})" fill="#f4bd2c" d="M0 -2C-13 -8 -12 -24 0 -23C12 -24 13 -8 0 -2Z"/>`).join('');
  save('mai', `<defs>${shape}</defs><g opacity=".36">${branch(1630, 40, 2.86, 900, 13, 1)}${branch(1630, 420, 2.5, 420, 9, 1)}${branch(-30, 940, -0.3, 760, 12, 1)}${branch(-30, 560, -0.7, 330, 8, 1)}${fall}</g>`);
}
console.log(fs.readdirSync(OUT).map((n) => `${n} ${fs.statSync(path.join(OUT, n)).size}`).join('\n'));
