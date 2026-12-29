// Tạo nền Trống đồng ui/nen/trong.svg từ hình mặt trống Đông Sơn của Tom Mai trên Wikimedia Commons (CC0, phạm vi công cộng).
// Hình gốc: https://commons.wikimedia.org/wiki/File:Trống_đồng_Đông_Sơn.svg
// Cách chạy: npm i --no-save svgo@4, rồi node cong-cu/trong-dong.js <file svg gốc>
const fs = require('fs'), path = require('path');
const COLOR = '#ffc861', FADE = 0.2, SIZE = 1460, X = 1130, Y = 560; // vàng đồng, mờ để chữ vẫn dễ đọc; cỡ mặt trống và tâm trên khung 1600 × 1000
(async () => {
  const { optimize } = await import('svgo');
  const raw = fs.readFileSync(process.argv[2], 'utf8').replace(/<circle\b[^>]*?\/>/, ''); // bỏ hình tròn trắng làm nền
  const { data } = optimize(raw, { multipass: true, floatPrecision: 2, plugins: ['preset-default', 'removeDimensions'] });
  const [, box] = /viewBox="([^"]+)"/.exec(data), [x, y, w, h] = box.split(/[ ,]+/).map(Number), k = SIZE / w;
  const body = data.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  if (/<(script|image|foreignObject|style)|href=|\son\w+=/i.test(body)) throw new Error('Hình có phần lạ, xem lại trước khi dùng.');
  const out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" width="1600" height="1000" preserveAspectRatio="xMidYMid slice"><g fill="${COLOR}" opacity="${FADE}" transform="translate(${+(X - (x + w / 2) * k).toFixed(2)} ${+(Y - (y + h / 2) * k).toFixed(2)}) scale(${k})">${body}</g></svg>\n`;
  fs.writeFileSync(path.join(__dirname, '..', 'ui', 'nen', 'trong.svg'), out); console.log('trong.svg', out.length);
})();
