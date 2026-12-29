// Sao lưu: một file .karapc gồm cài đặt, bài yêu thích, danh sách riêng, bài đã hát và điểm. Không gồm video, vì video tải lại được.
const { tr } = require('./lang');
const APP = 'KaraPC';
// Những thứ chỉ đúng với máy này hoặc cần giữ kín thì không đưa vào file.
const PRIVATE = ['token', 'tokenAt', 'sessionAt', 'address', 'splitWith', 'stageKey', 'keepFrom', 'pin', 'guest', 'store'];
const pack = (settings, library, at = new Date()) => JSON.stringify({ app: APP, kind: 'sao-luu', v: 1, at: at.toISOString(), settings: Object.fromEntries(Object.entries(settings).filter(([k]) => !PRIVATE.includes(k))), library: library.dump() }, null, 1);
function unpack(text) {
  let data; try { data = JSON.parse(text.replace(/^\ufeff/, '')); } catch { data = null; }
  if (!data || data.app !== APP || typeof data.library !== 'object' || !data.library) throw new Error(tr('Đây không phải file sao lưu của KaraPC, hoặc file đã hỏng.'));
  if (data.v > 1) throw new Error(tr('File này do bản KaraPC mới hơn tạo ra. Hãy cập nhật phần mềm trước.'));
  const settings = data.settings && typeof data.settings === 'object' ? data.settings : {};
  return { at: data.at, settings: Object.fromEntries(Object.entries(settings).filter(([k]) => !PRIVATE.includes(k))), library: data.library };
}
module.exports = { pack, unpack };
