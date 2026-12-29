// Biểu tượng Lucide, lấy từ một file chung.
const NS = 'http://www.w3.org/2000/svg';
export function icon(name) {
  const svg = document.createElementNS(NS, 'svg'), use = document.createElementNS(NS, 'use');
  svg.setAttribute('class', 'i'); svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `/ui/vendor/icons.svg#${name}`);
  svg.append(use);
  return svg;
}
export function setIcon(e, name) { if (e.dataset.icon === name && e.querySelector('svg')) return; e.dataset.icon = name; e.querySelector('svg')?.remove(); e.prepend(icon(name)); }
// Nút ghi sẵn data-icon trong trang thì được gắn hình ngay khi mở.
export function dress(root = document) { for (const e of root.querySelectorAll('[data-icon]')) setIcon(e, e.dataset.icon); }
