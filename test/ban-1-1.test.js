// Các phần thêm ở bản 1.1: chọn thư mục lưu bài, mục Giới thiệu, tiếng bản đối chứng trong kho bài.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const place = require('../lib/place'), { about, latest, newer, PAGES } = require('../lib/about'), { createDownloader } = require('../lib/downloader'), { createShelf } = require('../lib/shelf'), { createLibrary } = require('../lib/library'), { createPartner } = require('../lib/partner');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'karapc-')), A = 'a'.repeat(11), B = 'b'.repeat(11);
const put = (dir, name, text = 'x') => { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text); };
const store = (dir, id, title) => { put(dir, `video-tam/${id}.mp4`, id); put(dir, 'video-tam/danh-sach.json', JSON.stringify({ [id]: { title, at: 1, bytes: 11 } })); };

test('đổi thư mục lưu: chuyển đủ bài, gộp với bài đã có ở đó, xóa chỗ cũ, không đụng file khác', async () => {
  const from = temp(), to = place.inside(temp()), seen = []; store(from, A, 'Bài A'); put(from, 'tach-giong/k.nhac.m4a'); put(from, 'ban-khac/k.tieng.v.m4a'); put(from, 'cai-dat.json', '{}'); put(from, 'ban-khac/tam-not-k-v.m4a'); store(to, B, 'Bài B');
  assert.equal(place.inside(to), to); assert.deepEqual(place.size(from).count, 3);
  const { clean } = await place.move(from, to, { onProgress: (p) => seen.push(p) }); clean();
  assert.equal(seen.at(-1), 100); assert.deepEqual(fs.readdirSync(from), ['cai-dat.json']); assert.ok(fs.existsSync(path.join(to, 'ban-khac/k.tieng.v.m4a')));
  const tools = { tools: to, ensure: async () => {}, ffmpeg: () => null }; assert.deepEqual(createDownloader({ dir: to, tools }).list().map((x) => x.title).sort(), ['Bài A', 'Bài B']);
  // Đưa về chỗ mặc định thì thư mục riêng cũng được dọn.
  (await place.move(to, from)).clean(); assert.ok(!fs.existsSync(to)); assert.equal(createDownloader({ dir: from, tools }).list().length, 2);
});
test('đổi thư mục lưu sang ổ khác: hỏng giữa chừng thì bài vẫn ở chỗ cũ, xong thì ngày của file giữ nguyên', async () => {
  const from = temp(), to = place.inside(temp()), rename = fs.renameSync, copy = fs.promises.copyFile; store(from, A, 'Bài A'); put(from, 'tach-giong/k.nhac.m4a'); fs.utimesSync(path.join(from, 'tach-giong/k.nhac.m4a'), 1000, 1000);
  fs.renameSync = (a, b) => { if (String(a).startsWith(from) && String(b).startsWith(to)) throw Object.assign(new Error('khác ổ'), { code: 'EXDEV' }); return rename(a, b); };
  try {
    let n = 0; fs.promises.copyFile = async (a, b) => { if (++n === 2) { fs.writeFileSync(b, ''); throw new Error('rút ổ'); } return copy(a, b); };
    await assert.rejects(place.move(from, to), /vẫn nằm ở chỗ cũ/); assert.equal(place.size(from).count, 2); assert.equal(place.size(to).count, 0);
    fs.promises.copyFile = copy; const { clean } = await place.move(from, to); assert.equal(place.size(from).count, 2); clean(); assert.equal(place.size(from).count, 0); assert.equal(fs.statSync(path.join(to, 'tach-giong/k.nhac.m4a')).mtimeMs, 1e6);
  } finally { fs.renameSync = rename; fs.promises.copyFile = copy; }
});
test('thư mục không dùng được thì báo trước', async () => {
  const file = path.join(temp(), 'la-file'); fs.writeFileSync(file, ''); assert.ok(!place.usable(path.join(file, 'x'))); await assert.rejects(place.move(temp(), path.join(file, 'x')), /Không ghi được/);
});
test('kho bài: tiếng bản đối chứng tính vào dung lượng và xóa cùng bài', () => {
  const dir = temp(), tools = { tools: dir, ensure: async () => {}, ffmpeg: () => null }, splitter = { list: () => [], remove: () => true, touch() {} }; store(dir, A, 'Bài A'); put(dir, `ban-khac/${A}.tieng.v.m4a`, 'x'.repeat(50)); put(dir, `ban-khac/${A}.not.json`, '{"found":true}');
  const downloader = createDownloader({ dir, tools }), partner = createPartner({ dir, tools, search: async () => [], splitter }), shelf = createShelf({ downloader, splitter, partner, library: createLibrary({ file: path.join(dir, 'tv.json') }), limits: () => ({ keep: 0, room: 0 }) });
  assert.deepEqual(shelf.list().map((x) => [x.key, x.bytes, x.ref]), [[A, 61, true]]); assert.equal(shelf.remove([A]).count, 1); assert.deepEqual(fs.readdirSync(path.join(dir, 'ban-khac')), [`${A}.not.json`]);
});
test('giới thiệu: đủ thông tin, chỉ mở trang quen, nhận ra bản mới', async () => {
  assert.equal(about.version, require('../package.json').version); assert.ok(about.author && about.account && /^[\w-]+\/[\w-]+$/.test(about.repo)); for (const [name, url] of Object.entries(PAGES)) assert.match(url, /^https:\/\/[^/]+/, name);
  assert.ok(newer('v1.10.0', '1.9.2') && newer('1.2.0', '1.2.0-beta') && !newer('1.1.0', '1.1.0') && !newer('1.0.9', '1.1.0') && !newer('lạ', '1.1.0'));
  const reply = (status, body = {}) => async () => ({ status, ok: status === 200, json: async () => body });
  assert.deepEqual(await latest({ fetch: reply(200, { tag_name: 'v9.0.0' }), now: '1.1.0' }), { version: '9.0.0', newer: true, file: null }); assert.deepEqual(await latest({ fetch: reply(404) }), { version: null, newer: false, file: null });
  await assert.rejects(latest({ fetch: reply(403) }), /403/); await assert.rejects(latest({ fetch: async () => { throw new Error('x'); } }), /Không kết nối/);
});
test('kiểu nền tối và sáng: màu thanh tiêu đề trong phần mềm khớp với bảng màu, đủ hình, và bảng chọn có đủ kiểu', () => {
  const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), css = read('ui/nen.css'), all = [];
  for (const map of ['BACKS', 'LIGHTS']) {
    const backs = Object.fromEntries([...new RegExp(`const ${map} = \\{(.+?)\\}`).exec(read('main.js'))[1].matchAll(/(\w+): '(#\w+)'/g)].map((m) => [m[1], m[2]])); all.push(...Object.keys(backs));
    assert.equal(Object.keys(backs).length, 8); for (const [name, bar] of Object.entries(backs)) assert.equal(new RegExp(`\\[data-nen=${name}\\](?:\\[data-nen\\])? \\{[^}]*--bar: (#\\w+)`).exec(css)?.[1], bar, name);
    assert.deepEqual([...new RegExp(`const ${map} = \\[(.+)\\];`).exec(read('ui/control.js'))[1].matchAll(/\['(\w+)'/g)].map((m) => m[1]).sort(), Object.keys(backs).sort());
  }
  assert.equal(new Set(all).size, 16); for (const [, file] of css.matchAll(/url\(([^)]+)\)/g)) assert.ok(fs.existsSync(path.join(root, 'ui', file)), file);
});
test('đọc chữ trong hình: bỏ giữa chừng thì ffmpeg tắt ngay, để xóa được video', { skip: process.platform === 'win32' }, async () => {
  const { inThread } = require('../lib/partner'), dir = temp(), fake = path.join(dir, 'ffmpeg'), mark = path.join(dir, 'pid'); fs.writeFileSync(fake, `#!/bin/sh\necho $$ > "${mark}"\nexec sleep 30\n`, { mode: 0o755 });
  const stop = new AbortController(), work = inThread('lines', { ffmpeg: fake, file: 'x.mp4', duet: false }, stop.signal); while (!fs.existsSync(mark) || !fs.readFileSync(mark, 'utf8').trim()) await new Promise((ok) => setTimeout(ok, 20));
  const pid = +fs.readFileSync(mark, 'utf8'), from = Date.now(); stop.abort(); await assert.rejects(work, /hủy/); let alive = true; while (alive && Date.now() - from < 3000) { try { process.kill(pid, 0); await new Promise((ok) => setTimeout(ok, 20)); } catch { alive = false; } } assert.ok(!alive);
});
