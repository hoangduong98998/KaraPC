// Chỗ lưu các bài đã tải. Mặc định nằm trong thư mục dữ liệu của phần mềm, người dùng có thể chọn ổ hoặc thư mục khác.
const fs = require('fs');
const path = require('path');
const { openStore } = require('./store');
const { tr } = require('./lang');
const PARTS = ['video-tam', 'tach-giong', 'ban-khac', 'chuyen-doi']; // các thư mục con chứa bài, phần đã tách giọng, bản đối chứng và file đã chuyển đổi
const NAME = 'KaraPC-da-tai', INDEX = 'danh-sach.json', MARGIN = 1e9; // MARGIN: chừa lại trên ổ mới sau khi chuyển

// Trong thư mục người dùng chọn, phần mềm chỉ dùng một thư mục con của riêng nó, để không lẫn với file khác.
const inside = (picked) => (path.basename(picked) === NAME ? picked : path.join(picked, NAME));
// Dùng được không: tạo được thư mục và ghi được vào đó.
function usable(dir) {
  const file = path.join(dir, `.thu-${process.pid}`);
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, ''); fs.rmSync(file, { force: true }); return true; } catch { return false; }
}
const filesIn = (dir) => PARTS.flatMap((part) => {
  try { return fs.readdirSync(path.join(dir, part), { withFileTypes: true }).filter((f) => f.isFile()).map((f) => ({ name: path.join(part, f.name), loose: f.name.startsWith('tam-'), index: part === PARTS[0] && f.name.startsWith(INDEX), bytes: fs.statSync(path.join(dir, part, f.name)).size })); } catch { return []; }
});
const free = (dir) => { const d = fs.statfsSync(dir); return d.bavail * d.bsize; };
// Hai thư mục cùng ổ thì chuyển là đổi tên, gần như tức thì.
function sameDisk(from, to) {
  const a = path.join(from, `.thu-${process.pid}`), b = path.join(to, `.thu-${process.pid}`);
  try { fs.writeFileSync(a, ''); fs.renameSync(a, b); return true; } catch { return false; } finally { for (const f of [a, b]) fs.rmSync(f, { force: true }); }
}

// Chuyển mọi file của kho sang chỗ mới. Khác ổ thì chép xong hết mới xóa ở chỗ cũ, nên hỏng giữa chừng vẫn còn nguyên bài.
// Trả về clean: gọi sau khi đã ghi nhớ chỗ mới, để xóa các file ở chỗ cũ.
async function move(from, to, { onProgress = () => {} } = {}) {
  if (path.resolve(from) === path.resolve(to)) return { clean() {} };
  if (!usable(to)) throw new Error(tr('Không ghi được vào thư mục này. Hãy chọn thư mục khác.'));
  for (const part of PARTS) fs.mkdirSync(path.join(to, part), { recursive: true });
  const all = filesIn(from), files = all.filter((f) => !f.index && !f.loose), total = files.reduce((n, f) => n + f.bytes, 0), rename = sameDisk(from, to), done = [];
  if (!rename && free(to) < total + MARGIN) throw new Error(tr('Ổ đĩa mới không đủ chỗ cho các bài đang có. Hãy xóa bớt bài, hoặc chọn ổ khác.'));
  let bytes = 0;
  try {
    for (const f of files) {
      const a = path.join(from, f.name), b = path.join(to, f.name);
      done.push([a, b]);
      if (rename) fs.renameSync(a, b);
      else { const { atime, mtime } = fs.statSync(a); await fs.promises.copyFile(a, b); if (fs.statSync(b).size !== f.bytes) throw new Error(tr('chép thiếu')); fs.utimesSync(b, atime, mtime); } // giữ ngày của file, vì thời gian tự xóa tính theo đó
      bytes += f.bytes;
      onProgress(total ? Math.round((bytes / total) * 100) : 100);
    }
    // Chỗ mới có thể đã có bài từ trước: gộp hai danh sách.
    const list = (dir) => openStore(path.join(dir, PARTS[0], INDEX)).value || {}, both = { ...list(to), ...list(from) };
    fs.writeFileSync(path.join(to, PARTS[0], INDEX), JSON.stringify(both, null, 2), { flush: true });
  } catch (e) {
    for (const [a, b] of done) { try { if (rename) fs.renameSync(b, a); else fs.rmSync(b, { force: true }); } catch { /* giữ được bao nhiêu hay bấy nhiêu */ } }
    throw new Error(tr`Chưa chuyển được các bài sang chỗ mới, bài vẫn nằm ở chỗ cũ (${e.message}).`);
  }
  return {
    clean() {
      for (const f of all) fs.rmSync(path.join(from, f.name), { force: true });
      for (const dir of [...PARTS.map((p) => path.join(from, p)), ...(path.basename(from) === NAME ? [from] : [])]) { try { fs.rmdirSync(dir); } catch { /* còn file khác thì để lại */ } }
    },
  };
}
const size = (dir) => { const files = filesIn(dir).filter((f) => !f.loose); // file tam-: đang tải dở, không phải bài
  return { count: files.filter((f) => !f.index).length, bytes: files.reduce((n, f) => n + f.bytes, 0) }; };
module.exports = { inside, usable, move, size, NAME, PARTS };
