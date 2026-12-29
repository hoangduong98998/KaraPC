// File JSON của phần mềm (danh sách bài, cài đặt). Ghi ra file tạm rồi mới đổi tên, nên mất điện giữa chừng vẫn còn bản cũ.
// Luôn giữ thêm bản liền trước (.cu) để dùng khi file chính không đọc được.
const fs = require('fs');
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const read = (file) => { const x = JSON.parse(fs.readFileSync(file, 'utf8')); if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error('nội dung lạ'); return x; };
// Trả về nội dung, null khi chưa có file, false khi có mà không đọc được. Phần mềm khác đang giữ file thì chờ một lúc.
function load(file, patience) {
  for (let i = 0; ; i++) { try { return read(file); } catch (e) { if (e.code === 'ENOENT') return null; if (!e.code || i * 100 >= patience) return false; pause(100); } }
}
// value: nội dung đang có, hoặc null. sure: false khi file chính hỏng, lúc đó value lấy từ bản liền trước nếu còn.
function openStore(file, { onError = () => {}, retry = 300, patience = 4000 } = {}) {
  const main = load(file, patience), old = main ? null : load(file + '.cu', patience);
  let good = !!main, unread = main === false, text = '', timer = null, tries = 0;
  function write() {
    clearTimeout(timer);
    try {
      if (unread) { try { fs.copyFileSync(file, file + '.hong'); } catch (e) { if (e.code !== 'ENOENT') throw e; } unread = false; } // file chưa đọc được có khi vẫn tốt, chỉ đang bị giữ: cất đi rồi mới ghi đè
      fs.writeFileSync(file + '.moi', text, { flush: true });
      if (good) { try { fs.copyFileSync(file, file + '.cu'); } catch { /* bản dự phòng cũ hơn một lần ghi */ } }
      fs.renameSync(file + '.moi', file);
      good = true;
    } catch (e) { if (++tries > 20) onError(e); else timer = setTimeout(write, retry); } // file đang bị giữ, lát nữa ghi lại bản mới nhất
  }
  return { value: main || old || null, sure: main !== false && !old && old !== false, save(data) { text = JSON.stringify(data, null, 2); tries = 0; write(); } };
}
module.exports = { openStore };
