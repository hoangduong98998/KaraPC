// Ai hát một bài: by là người thứ nhất, by2 là người hát cùng, để trống khi hát một mình.
const { tr } = require('./lang');
const text = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// Chỉ ghi ô thứ hai thì coi như người thứ nhất. Hai ô cùng một tên thì là một người.
function pair(by, by2, n = 24) {
  const a = text(by, n), b = text(by2, n);
  return a && b && a.toLocaleLowerCase('vi') !== b.toLocaleLowerCase('vi') ? { by: a, by2: b } : { by: a || b, by2: '' };
}
const both = (x) => [x?.by, x?.by2].filter(Boolean).join(tr(' và ')); // "Lan" hoặc "Lan và Minh"
const chose = (x) => (!x?.by ? '' : x.by2 ? tr`${x.by} và ${x.by2} cùng hát` : tr`${x.by} chọn`);
module.exports = { pair, both, chose };
