// Đóng gói bộ cài: node cong-cu/dong-goi.js <thư mục làm việc trống>. Cần Node có npm. Ra file dong-goi/KaraPC-Setup-<bản>.exe trong thư mục làm việc.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const root = path.join(__dirname, '..'), work = path.resolve(process.argv[2] || path.join(root, '..', 'KaraPC-dong-goi')), app = path.join(work, 'app');
const pack = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
for (const x of ['main.js', 'preload.js', 'LICENSE', 'LICENSES.txt', 'lib', 'ui']) fs.cpSync(path.join(root, x), path.join(app, x), { recursive: true });
fs.mkdirSync(path.join(app, 'test'), { recursive: true });
for (const x of fs.readdirSync(path.join(root, 'test')).filter((n) => /^tu-kiem-tra.*\.js$/.test(n))) fs.copyFileSync(path.join(root, 'test', x), path.join(app, 'test', x));
const have = path.join(root, 'electron'); // Chay-thu.bat đã tải sẵn phần nền này thì dùng luôn, khỏi tải lại
if (fs.existsSync(path.join(have, 'electron.exe'))) pack.build.electronDist = have;
pack.build.electronVersion = pack.devDependencies.electron; delete pack.scripts;
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify(pack, null, 2));
const run = (cmd) => execSync(cmd, { cwd: work, stdio: 'inherit' });
if (!fs.existsSync(path.join(work, 'node_modules', 'electron-builder'))) { fs.writeFileSync(path.join(work, 'package.json'), '{"name":"dong-goi","private":true}'); run('npm i electron-builder@26.18.0 --ignore-scripts --no-audit --no-fund'); }
run(`node "${path.join('node_modules', 'electron-builder', 'cli.js')}" --win nsis --x64 --publish never --projectDir app`);
for (const x of fs.readdirSync(path.join(app, 'dong-goi')).filter((n) => n.endsWith('.exe'))) console.log('Xong', path.join(app, 'dong-goi', x), fs.statSync(path.join(app, 'dong-goi', x)).size);
