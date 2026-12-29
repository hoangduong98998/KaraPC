// Ngôn ngữ của phần mềm. Câu tiếng Việt nằm ngay trong mã và được bọc bằng tr, bản tiếng Anh tra trong lib/en.js.
// tr('Đã lưu.') hoặc tr`Đã xóa ${n} bài`, câu sau tra theo khóa 'Đã xóa {0} bài'.
const fs = require('fs');
const WORDS = { vi: {}, en: require('./en') };
let lang = 'vi';

// Trong bản dịch, {0} là phần điền vào, {0|song|songs} chọn chữ theo số ít hay số nhiều. Hàm này cũng được gửi nguyên văn tới các trang giao diện.
function fill(words, s, values) {
  if (typeof s === 'string') return words[s] ?? s;
  const key = s.reduce((a, part, i) => `${a}{${i - 1}}${part}`), text = words[key];
  if (text === undefined) return s.reduce((a, part, i) => a + values[i - 1] + part);
  return text.replace(/\{(\d+)(?:\|([^|}]*)\|([^}]*))?\}/g, (_all, i, one, many) => (one === undefined ? values[i] : String(values[i]) === '1' ? one : many));
}
const tr = (s, ...values) => fill(WORDS[lang], s, values);
const setLang = (l) => { lang = WORDS[l] ? l : 'vi'; };
// Lần đầu mở phần mềm: Windows tiếng Việt hoặc đặt vùng Việt Nam thì dùng tiếng Việt.
const guess = (languages, country) => (/^vi\b/i.test(languages?.[0] || '') || country === 'VN' ? 'vi' : 'en');

// Trang HTML: dịch phần chữ và các thuộc tính có chữ.
function page(html, words = WORDS[lang]) {
  if (words === WORDS.vi) return html;
  const say = (text) => { const key = text.trim(); return words[key] === undefined ? text : text.replace(key, () => words[key]); };
  return html.replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<[^>]+>|[^<]+/g, (part, code) => (
    code || part.startsWith('<!') ? part : part[0] !== '<' ? say(part)
      : part.replace('<html lang="vi">', `<html lang="${lang}">`).replace(/ (placeholder|aria-label|title|alt)="([^"]+)"/g, (_all, name, text) => ` ${name}="${say(text)}"`)));
}
// Mã lang.js mà các trang nạp: từ điển của ngôn ngữ đang dùng, và cách viết số theo ngôn ngữ đó.
const script = () => `const words = ${JSON.stringify(WORDS[lang])};
export const lang = '${lang}';
${fill}
export const tr = (s, ...values) => fill(words, s, values);
export const decimal = (text) => (lang === 'vi' ? String(text).replace('.', ',') : String(text));
const [B, M, K] = lang === 'vi' ? [' T', ' Tr', ' N'] : ['B', 'M', 'K'];
export const views = (n) => tr\`\${decimal(n >= 1e9 ? (n / 1e9).toFixed(1) + B : n >= 1e6 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + M : n >= 1e3 ? Math.round(n / 1e3) + K : n)} lượt xem\`;
`;
// Nội dung của một file giao diện theo ngôn ngữ đang dùng, null là file không cần dịch.
function dressed(file) {
  if (/[/\\]ui[/\\]lang\.js$/.test(file)) return script();
  return lang !== 'vi' && /[/\\]ui[/\\][^/\\]+\.html$/.test(file) ? page(fs.readFileSync(file, 'utf8')) : null;
}
module.exports = { tr, setLang, getLang: () => lang, guess, page, script, dressed, WORDS };
