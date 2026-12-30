// Thông tin cho mục Giới thiệu, và hỏi GitHub xem đã có bản mới chưa. Tên tác giả, giấy phép và địa chỉ lấy từ package.json.
const pack = require('../package.json');
const { tr } = require('./lang');
const REPO = String(pack.homepage || '').replace(/^https:\/\/github\.com\/|\/+$/g, '');
const LICENSES = { 'GPL-3.0-only': ['GNU GPL 3.0', 'https://www.gnu.org/licenses/gpl-3.0.html'] };
const [license, terms] = LICENSES[pack.license] || [pack.license || '', ''];
// Các trang mà mục Giới thiệu được phép mở, để nút bấm không mở được địa chỉ lạ.
const PAGES = {
  repo: `https://github.com/${REPO}`, issues: `https://github.com/${REPO}/issues/new`, releases: `https://github.com/${REPO}/releases/latest`, author: pack.author.url, license: terms,
  electron: 'https://github.com/electron/electron', ytdlp: 'https://github.com/yt-dlp/yt-dlp', ffmpeg: 'https://ffmpeg.org', nghe: 'https://github.com/k2-fsa/sherpa-onnx', onnx: 'https://github.com/microsoft/onnxruntime', uvr: 'https://github.com/Anjok07/ultimatevocalremovergui',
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
// Bộ cài của một bản đăng trên GitHub: đúng tên, nằm đúng kho này và có mã SHA-256. Thiếu một thứ thì coi như không có.
function setupOf(release, version, base) {
  const f = (Array.isArray(release.assets) ? release.assets : []).find((a) => a?.name === `KaraPC-Setup-${version}.exe`), sha = /^sha256:([0-9a-f]{64})$/i.exec(f?.digest || '')?.[1].toLowerCase();
  return f && sha && String(f.browser_download_url).startsWith(base) && f.size > 0 && f.size < 1e9 ? { url: f.browser_download_url, size: f.size, sha } : null;
}
// Trả về { version, newer, file }, version là null khi chưa có bản nào được đăng. from: máy chủ giả để thử phần cập nhật.
async function latest({ fetch = globalThis.fetch, now = pack.version, from = '' } = {}) {
  let r;
  try { r = await fetch(from || `https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(8000) }); } catch { throw new Error(tr('Không kết nối được tới GitHub. Hãy kiểm tra mạng rồi thử lại.')); }
  if (r.status === 404) return { version: null, newer: false, file: null };
  if (!r.ok) throw new Error(tr`GitHub chưa trả lời được (mã ${r.status}). Hãy thử lại sau.`);
  const release = await r.json(), version = String(release.tag_name || '').replace(/^v/, '');
  return { version, newer: newer(version, now), file: setupOf(release, version, from ? new URL('/', from).href : `https://github.com/${REPO}/releases/download/`) };
}
const about = { version: pack.version, author: pack.author.name, account: String(pack.author.url || '').split('/').pop(), license, terms, repo: REPO };
module.exports = { about, latest, newer, PAGES };
