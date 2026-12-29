// Tiếng Anh: mọi câu trong phần mềm đều có bản dịch, và trang gửi tới giao diện không còn sót tiếng Việt.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { tr, setLang, page, script, guess, WORDS } = require('../lib/lang');
const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), VI = /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]|[\u1ea0-\u1ef9]/i;
const FILES = ['main.js', ...['lib', 'ui'].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith('.js') && !['en.js', 'lang.js'].includes(f)).map((f) => `${d}/${f}`))];

// Lấy khóa của mọi tr('...') và tr`...` trong mã.
const quoted = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/y, text = (code, at) => { quoted.lastIndex = at; return quoted.exec(code)[0]; };
function template(code, i) {
  let key = '', n = 0;
  while (code[i] !== '`') { if (code.startsWith('${', i)) { i = after(code, i + 2); key += `{${n++}}`; } else key += code[i++]; }
  return { key, end: i + 1 };
}
function after(code, i) {
  for (let deep = 0; ;) { const c = code[i]; if (c === '`') i = template(code, i + 1).end; else if (c === "'" || c === '"') i += text(code, i).length; else { if (c === '{') deep++; if (c === '}' && deep-- === 0) return i + 1; i++; } }
}
const keysOf = (code) => [...code.matchAll(/\btr([(`])(?=[`'"]?)/g)].map((m) => { const i = m.index + m[0].length; return m[1] === '`' ? template(code, i).key : /['"]/.test(code[i]) ? Function(`return ${text(code, i)}`)() : null; }).filter((k) => k !== null);
// Các câu nằm trong bảng, được dịch lúc hiện ra.
const strings = (s) => [...s.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => Function(`return '${m[1]}'`)()), line = (f, start) => read(f).split('\n').find((l) => l.startsWith(start));
const tables = () => [
  ...strings(line('ui/control.js', 'const GENRES')).filter((s) => s[0] !== '#'), ...strings(line('lib/pitch.mjs', 'const NAMES')), ...['export const LEVELS', 'export const PARTS', 'const PRAISE', 'const ADVICE'].flatMap((s) => strings(line('lib/score.mjs', s))), ...strings(line('lib/sounds.js', 'const GUIDE')),
  ...keysOf(read('lib/score.mjs')), ...strings(line('main.js', 'const CHANGING')), 'Không đọc được tiếng của bài này.', 'Không đọc được hình của video.',
];
const PAGES = ['control', 'stage', 'remote'].map((n) => `ui/${n}.html`), SAME = /^(KaraPC|Kara|PC|Karaoke|Noel|Allow access|English|Tiếng Việt|N|[\d\s:%+−.●]*|\d+ GB)$/;
function pageKeys(f) { const seen = new Set(); page(read(f), new Proxy({}, { get: (_t, k) => { seen.add(k); } })); return [...seen]; }

test('mọi câu đều có bản tiếng Anh', () => {
  const keys = [...FILES.flatMap((f) => keysOf(read(f))), ...tables(), ...PAGES.flatMap(pageKeys).filter((k) => !SAME.test(k)), '{0} lượt xem'];
  assert.ok(keys.length > 600);
  assert.deepEqual([...new Set(keys)].filter((k) => WORDS.en[k] === undefined), []);
  assert.deepEqual(Object.keys(WORDS.en).filter((k) => !keys.includes(k)), [], 'câu không còn dùng');
});

test('bản dịch giữ đủ chỗ điền và không làm hỏng trang', () => {
  const holes = (s) => [...new Set([...s.matchAll(/\{(\d+)/g)].map((m) => m[1]))].sort().join();
  for (const [vi, en] of Object.entries(WORDS.en)) {
    assert.equal(holes(en), holes(vi), vi);
    assert.ok(en && (en === vi || !VI.test(en.replace(/Tết|Dó|Đông Sơn|Trịnh Công Sơn/g, ''))), en);
  }
  for (const f of PAGES) {
    for (const k of pageKeys(f).filter((x) => WORDS.en[x])) assert.ok(!/[<>&]/.test(WORDS.en[k]), k);
    const html = page(read(f), WORDS.en).replace(/<!--[\s\S]*?-->|<style[\s\S]*?<\/style>/g, '').replace(/Tiếng Việt/g, '');
    assert.ok(!VI.test(html.replace(/Tết/g, '')), VI.exec(html)?.input.slice(VI.exec(html).index - 40, VI.exec(html).index + 40));
    assert.equal((html.match(/"/g) || []).length % 2, 0, 'dấu ngoặc kép trong thuộc tính');
  }
});

test('điền chữ, số ít và số nhiều, chọn tiếng lần đầu', async () => {
  setLang('en');
  try {
    assert.equal(tr('Đã lưu.'), 'Saved.');
    assert.equal(tr`${1} bài`, '1 song'); assert.equal(tr`${3} bài`, '3 songs');
    assert.equal(tr('Câu chưa dịch'), 'Câu chưa dịch');
    assert.match(page(read('ui/control.html')), /<html lang="en">[\s\S]*data-icon="music">Songs</);
    const ui = await import(`data:text/javascript,${encodeURIComponent(script())}`);
    assert.equal(ui.lang, 'en'); assert.equal(ui.views(1234567), '1.2M views'); assert.equal(ui.tr`Điểm ${88}`, 'Score 88');
  } finally { setLang('vi'); }
  assert.equal(tr`${3} bài`, '3 bài'); assert.equal(page('<html lang="vi">Tìm'), '<html lang="vi">Tìm');
  const ui = await import(`data:text/javascript,${encodeURIComponent(script())}`);
  assert.equal(ui.views(1234567), '1,2 Tr lượt xem'); assert.equal(ui.views(12), '12 lượt xem');
  assert.equal(guess(['vi-VN', 'en-US'], 'US'), 'vi'); assert.equal(guess(['en-US'], 'VN'), 'vi'); assert.equal(guess(['en-US'], 'US'), 'en'); assert.equal(guess([], ''), 'en');
});
