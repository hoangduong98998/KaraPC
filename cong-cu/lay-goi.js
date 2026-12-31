// Lấy bộ biểu tượng Lucide và phông chữ Be Vietnam Pro từ npm, chỉ giữ phần giao diện cần dùng.
// Chạy một lần khi đóng gói: node cong-cu/lay-goi.js
const fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os'), { execFileSync } = require('child_process');
const OUT = path.join(__dirname, '..', 'ui', 'vendor');
const PACKS = {
  icons: ['https://registry.npmjs.org/lucide-static/-/lucide-static-1.96.0.tgz', '55faf332b704730797ac13af8158324f35ac6e700076f9850c537d342a21ee58'],
  font: ['https://registry.npmjs.org/@fontsource/be-vietnam-pro/-/be-vietnam-pro-6.0.1.tgz', '68d2f1ca246e3ff487dee87232aeff3ba342854763c9d6149d284056c85146b4'],
};
const ICONS = 'search x plus check star history folder-open list-music trophy swords mic hand smartphone settings play pause rotate-ccw skip-forward minus volume-2 monitor monitor-up maximize-2 minimize-2 arrow-up arrow-down arrow-up-left party-popper sparkles megaphone ellipsis-vertical house user-round user-round-plus music trash-2 qr-code heart chevron-left chevron-right mic-off drum bell image download list-checks list-plus lock folder file-video pencil repeat-2 save archive-restore lightbulb refresh-cw info wind frown balloon bug copy file-text'.split(' ');
const WEIGHTS = [400, 600, 800];

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'karapc-')), tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  const get = async (name) => {
    const [url, sha] = PACKS[name], buf = Buffer.from(await (await fetch(url)).arrayBuffer()), to = path.join(tmp, name), tgz = to + '.tgz';
    if (crypto.createHash('sha256').update(buf).digest('hex') !== sha) throw new Error(`Gói ${name} không đúng mã kiểm tra.`);
    fs.mkdirSync(to); fs.writeFileSync(tgz, buf); execFileSync(tar, ['-xzf', tgz, '-C', to]);
    return path.join(to, 'package');
  };
  fs.mkdirSync(OUT, { recursive: true });
  const icons = await get('icons'), font = await get('font');
  const symbol = (n) => { const s = fs.readFileSync(path.join(icons, 'icons', `${n}.svg`), 'utf8'), inner = s.slice(s.indexOf('>', s.indexOf('<svg')) + 1, s.lastIndexOf('</svg>')); return `<symbol id="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner.replace(/\s*\n\s*/g, '')}</symbol>`; };
  fs.writeFileSync(path.join(OUT, 'icons.svg'), `<svg xmlns="http://www.w3.org/2000/svg">\n${ICONS.map(symbol).join('\n')}\n</svg>\n`);
  for (const w of WEIGHTS) for (const set of ['latin', 'vietnamese']) fs.copyFileSync(path.join(font, 'files', `be-vietnam-pro-${set}-${w}-normal.woff2`), path.join(OUT, `chu-${set}-${w}.woff2`));
  fs.copyFileSync(path.join(font, 'LICENSE'), path.join(OUT, 'BeVietnamPro-LICENSE.txt'));
  fs.copyFileSync(path.join(icons, 'LICENSE'), path.join(OUT, 'Lucide-LICENSE.txt'));
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('xong', fs.readdirSync(OUT).join(' '));
})().catch((e) => { console.error(e.message); process.exit(1); });
