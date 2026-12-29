// Nhận diện link người dùng dán vào: YouTube, link file video trực tiếp, hoặc trang khác để yt-dlp thử.
const { tr } = require('./lang');
const ID = /^[A-Za-z0-9_-]{11}$/;

function parseLink(input) {
  const text = String(input || '').trim();
  if (!text) return { type: 'error', message: tr('Bạn chưa dán link.') };
  if (ID.test(text)) return { type: 'youtube', id: text };

  if (/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^https?:\/\//i.test(text)) return { type: 'error', message: tr('Chỉ nhận link http hoặc https.') };
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text);
  } catch {
    return { type: 'error', message: tr('Link không hợp lệ.') };
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    if (ID.test(id)) return { type: 'youtube', id };
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = url.searchParams.get('v');
    if (v && ID.test(v)) return { type: 'youtube', id: v };
    const m = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/);
    if (m) return { type: 'youtube', id: m[1] };
    return { type: 'error', message: tr('Không tìm thấy mã video trong link YouTube này.') };
  }
  if (/\.(mp4|webm|m4v|mov|ogv)$/i.test(url.pathname)) return { type: 'file', url: url.href };
  // Chữ có dấu chấm như "T.N.T" không phải link, nên trang khác phải dán đủ https://
  if (/^https?:\/\//i.test(text) && url.hostname.includes('.')) return { type: 'web', url: url.href };
  return { type: 'error', message: tr('Link không hợp lệ.') };
}

module.exports = { parseLink };
