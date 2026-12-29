// Đọc phần đầu file MP4 phân đoạn của YouTube: đoạn khởi tạo và bảng mục lục (sidx).
// Nhờ bảng này trình phát biết giây thứ mấy nằm ở byte nào, nên vừa tải vừa phát và tua được.
const { tr } = require('./lang');
function parseIndex(head) {
  let pos = 0, initEnd = 0;
  while (pos + 8 <= head.length) {
    const size = head.readUInt32BE(pos), type = head.toString('latin1', pos + 4, pos + 8);
    if (size < 8) return null;
    if (type === 'moov') initEnd = pos + size;
    if (type === 'sidx') {
      if (!initEnd || pos + size > head.length) return null;
      return { init: [0, initEnd - 1], segments: readSidx(head, pos, size) };
    }
    if (type === 'moof' || type === 'mdat') return null;
    pos += size;
  }
  return null;
}

function readSidx(b, pos, size) {
  const version = b[pos + 8], scale = b.readUInt32BE(pos + 16);
  let p = pos + 20, time, first;
  if (version === 0) { time = b.readUInt32BE(p); first = b.readUInt32BE(p + 4); p += 8; }
  else { time = Number(b.readBigUInt64BE(p)); first = Number(b.readBigUInt64BE(p + 8)); p += 16; }
  const count = b.readUInt16BE(p + 2);
  p += 4;
  let offset = pos + size + first;
  const out = [];
  for (let i = 0; i < count; i++, p += 12) {
    const ref = b.readUInt32BE(p), bytes = ref & 0x7fffffff, length = b.readUInt32BE(p + 4);
    if (ref >>> 31) throw new Error(tr('Mục lục nhiều tầng chưa hỗ trợ.'));
    out.push({ from: offset, to: offset + bytes - 1, start: time / scale, end: (time + length) / scale });
    offset += bytes;
    time += length;
  }
  return out;
}

module.exports = { parseIndex };
