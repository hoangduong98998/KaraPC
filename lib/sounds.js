// Tiếng và ảnh cổ vũ của người dùng: chép file vào thư mục này là có thêm nút. Tiếng và ảnh trùng tên thì chung một nút.
const fs = require('fs');
const path = require('path');
const { tr } = require('./lang');
const MAX = 16, MAX_BYTES = 10e6, SOUND = /\.(mp3|wav|ogg|m4a)$/i, IMAGE = /\.(gif|png|webp|jpe?g)$/i;
const GUIDE = 'Chép file vào thư mục này để có thêm nút cổ vũ (tối đa 16 nút, mỗi file dưới 10 MB).\r\nTiếng: MP3, WAV, OGG hoặc M4A. Ảnh, kể cả ảnh động: GIF, WEBP, PNG hoặc JPG.\r\nTên file là tên nút trong phần mềm. Tiếng và ảnh trùng tên thì chung một nút, ví dụ "Tuyet voi.mp3" và "Tuyet voi.gif".\r\n';

function createSounds({ folder, server, onChange = () => {} }) {
  const urls = new Map();
  let timer = null;
  fs.mkdirSync(folder, { recursive: true });
  const guide = path.join(folder, tr('Huong-dan.txt')), text = '\ufeff' + tr(GUIDE);
  try { if (!fs.existsSync(guide) || fs.readFileSync(guide, 'utf8') !== text) fs.writeFileSync(guide, text); } catch { /* file hướng dẫn không bắt buộc */ }
  const small = (f) => { const s = fs.statSync(path.join(folder, f)); return s.isFile() && s.size <= MAX_BYTES; };
  // Mỗi nút gồm tên, file tiếng và file ảnh. Thiếu một trong hai cũng được.
  function buttons() {
    const all = new Map();
    for (const f of fs.readdirSync(folder).sort()) {
      const kind = SOUND.test(f) ? 'sound' : IMAGE.test(f) ? 'image' : null;
      if (!kind || !small(f)) continue;
      const label = path.basename(f, path.extname(f)), key = label.toLowerCase(), b = all.get(key) || { label };
      b[kind] ??= f; all.set(key, b);
    }
    return [...all.values()].slice(0, MAX);
  }
  const nameOf = (b) => 'tep:' + (b.sound || b.image);
  // Thay file cùng tên thì nghe tiếng mới, thấy ảnh mới.
  function link(f) {
    if (!f) return null;
    const file = path.join(folder, f), key = `${f} ${fs.statSync(file).mtimeMs}`;
    if (!urls.has(key)) urls.set(key, server.addMedia(file));
    return urls.get(key);
  }
  try { fs.watch(folder, () => { clearTimeout(timer); timer = setTimeout(onChange, 500); }).unref(); } catch { /* chỉ cập nhật khi mở lại */ }
  return {
    folder,
    list() { try { return buttons().map((b) => ({ name: nameOf(b), label: b.label.slice(0, 24), image: !!b.image })); } catch { return []; } },
    // Chỉ nhận tên có trong thư mục, nên điện thoại không đọc được file khác.
    open(name) { const b = buttons().find((x) => nameOf(x) === name); return b ? { url: link(b.sound), image: link(b.image) } : null; },
  };
}
module.exports = { createSounds };
