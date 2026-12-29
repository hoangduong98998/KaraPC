// In phần giới thiệu của bản trong package.json, lấy từ BAN-MOI.md, để GitHub đăng cùng bộ cài: node cong-cu/gioi-thieu-ban.js
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), { version } = require('../package.json');
const part = fs.readFileSync(path.join(root, 'BAN-MOI.md'), 'utf8').replace(/\r/g, '').split(/^## /m).slice(1).find((x) => x.split('\n', 1)[0].trim() === version);
if (!part) { console.error(`BAN-MOI.md chưa có mục ${version}.`); process.exit(1); }
console.log(`**Tải về:** file \`KaraPC-Setup-${version}.exe\` ở mục Assets bên dưới. Cần Windows 10 hoặc 11 bản 64-bit. Bộ cài chưa có chữ ký số, nên nếu Windows hiện cảnh báo thì bấm **More info**, rồi **Run anyway**. Đang dùng bản cũ thì cài đè, bài đã tải, điểm và cài đặt được giữ nguyên.

**Có gì mới**

${part.split('\n').slice(1).join('\n').trim()}`);
