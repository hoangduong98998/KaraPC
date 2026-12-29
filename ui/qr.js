import { tr } from './lang.js';
import qrcode from './vendor/qrcode.mjs';
// Vẽ mã QR thành SVG, luôn nền trắng để máy nào cũng quét được.
export function drawQr(box, text) {
  if (!text) { box.replaceChildren(); return; }
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), quiet = 3, size = n + quiet * 2;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), back = document.createElementNS(ns, 'rect'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', tr('Mã QR để chọn bài bằng điện thoại'));
  svg.setAttribute('shape-rendering', 'crispEdges');
  back.setAttribute('width', size); back.setAttribute('height', size); back.setAttribute('fill', '#fff');
  path.setAttribute('d', d); path.setAttribute('fill', '#000');
  svg.append(back, path);
  box.replaceChildren(svg);
}
