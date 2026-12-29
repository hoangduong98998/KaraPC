// Thông tin cho mục Giới thiệu, và hỏi GitHub xem đã có bản mới chưa. Tên tác giả, giấy phép và địa chỉ lấy từ package.json.
const pack = require('../package.json');
const REPO = String(pack.homepage || '').replace(/^https:\/\/github\.com\/|\/+$/g, '');
const LICENSES = { 'GPL-3.0-only': ['GNU GPL 3.0', 'https://www.gnu.org/licenses/gpl-3.0.html'] };
const [license, terms] = LICENSES[pack.license] || [pack.license || 'Chưa công bố', ''];
// Các trang mà mục Giới thiệu được phép mở, để nút bấm không mở được địa chỉ lạ.
const PAGES = {
  repo: `https://github.com/${REPO}`, issues: `https://github.com/${REPO}/issues/new`, releases: `https://github.com/${REPO}/releases/latest`, author: pack.author.url, license: terms,
  electron: 'https://github.com/electron/electron', ytdlp: 'https://github.com/yt-dlp/yt-dlp', ffmpeg: 'https://ffmpeg.org', onnx: 'https://github.com/microsoft/onnxruntime', uvr: 'https://github.com/Anjok07/ultimatevocalremovergui',
  stretch: 'https://github.com/Signalsmith-Audio/signalsmith-stretch', qr: 'https://github.com/kazuhikoarase/qrcode-generator', lucide: 'https://lucide.dev', font: 'https://github.com/bettergui/BeVietnamPro', sound: 'https://freesound.org',
  drum: 'https://commons.wikimedia.org/wiki/File:Tr%E1%BB%91ng_%C4%91%E1%BB%93ng_%C4%90%C3%B4ng_S%C6%A1n.svg',
};
// 1.10.0 mới hơn 1.9.2. Bản thử (1.2.0-beta) đứng trước bản chính cùng số.
function newer(a, b) {
  const read = (v) => { const [, x, y, z, more = ''] = /^v?(\d+)\.(\d+)\.(\d+)(-.*)?$/.exec(String(v).trim()) || []; return x === undefined ? null : [+x, +y, +z, more ? 0 : 1]; }, p = read(a), q = read(b);
  if (!p || !q) return false;
  const i = p.findIndex((n, k) => n !== q[k]);
  return i >= 0 && p[i] > q[i];
}
// Chỉ hỏi khi người dùng bấm. Trả về { version, newer }, version là null khi chưa có bản nào được đăng.
async function latest({ fetch = globalThis.fetch, now = pack.version } = {}) {
  let r;
  try { r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(8000) }); } catch { throw new Error('Không kết nối được tới GitHub. Hãy kiểm tra mạng rồi thử lại.'); }
  if (r.status === 404) return { version: null, newer: false };
  if (!r.ok) throw new Error(`GitHub chưa trả lời được (mã ${r.status}). Hãy thử lại sau.`);
  const version = String((await r.json()).tag_name || '').replace(/^v/, '');
  return { version, newer: newer(version, now) };
}
const about = { version: pack.version, author: pack.author.name, account: String(pack.author.url || '').split('/').pop(), license, terms, repo: REPO };
module.exports = { about, latest, newer, PAGES };
