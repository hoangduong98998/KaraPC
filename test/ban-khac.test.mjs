import test from 'node:test'; import assert from 'node:assert'; import { createRequire } from 'node:module';
import { createLineFinder, whoSings, sexOf, lyrics } from '../lib/lyric-lines.mjs'; import { align, toHere, toThere, moveNotes, fit } from '../lib/align.mjs';
const require = createRequire(import.meta.url), { parts, query, alike, sung, duets } = require('../lib/titles');

test('đọc tên video: bỏ chữ thừa, giữ tên bài và ca sĩ', () => {
  assert.deepEqual(parts('KARAOKE | DIỄM XƯA | TONE NAM'), ['DIỄM XƯA']);
  assert.deepEqual(parts('Diễm Xưa Karaoke Tone Nam (Dm) | Nhạc Sống Chất Lượng Cao').slice(0, 1), ['Diễm Xưa']);
  assert.equal(query('Chúng Ta Của Hiện Tại - Sơn Tùng M-TP | Karaoke Beat Chuẩn'), 'Chúng Ta Của Hiện Tại Sơn Tùng M-TP');
  assert.ok(alike('Karaoke Diễm Xưa Tone Nữ', 'Khánh Ly - Diễm xưa (Lyrics)') > 0.9);
  assert.ok(alike('Karaoke Diễm Xưa', 'Khánh Ly - Hạ trắng (Lyrics)') < 0.5);
  const wanted = 'SƠN TÙNG M-TP | CHÚNG TA CỦA HIỆN TẠI | KARAOKE VERSION'; // bài khác của cùng ca sĩ thì phải xếp sau
  for (const other of ['SƠN TÙNG M-TP | CHÚNG TA CỦA TƯƠNG LAI | OFFICIAL MUSIC VIDEO', 'SƠN TÙNG M-TP | ĐỪNG LÀM TRÁI TIM ANH ĐAU']) assert.ok(alike(wanted, other) < alike(wanted, 'SƠN TÙNG M-TP | CHÚNG TA CỦA HIỆN TẠI | AUDIO') - 0.1, other);
  assert.ok(alike('Karaoke Vùng Lá Me Bay Như Quỳnh - Nhạc Sống Tone Nữ | Hoài Phong Organ', 'Vùng Lá Me Bay - Quỳnh Như | Official Lyrics Video') > 0.5);
});
test('chọn bản có ca sĩ và bản song ca để so', () => {
  const song = { id: 'x', title: 'Diễm Xưa Karaoke Tone Nam', duration: 240 }, list = [['a', 'Diễm Xưa Karaoke Song Ca', 240], ['b', 'Diễm Xưa - Khánh Ly (Lyrics)', 250], ['c', 'Diễm xưa live', 245], ['d', 'Hạ trắng - Khánh Ly', 240], ['e', 'Diễm xưa - Khánh Ly', 900], ['x', 'Diễm Xưa', 240]].map(([id, title, duration]) => ({ id, title, duration, views: 1000 }));
  assert.deepEqual(sung(song, list).map((s) => s.id), ['b', 'c']);
  assert.deepEqual(duets(song, list).map((s) => s.id), ['a']);
});

// Vẽ các khung hình nhỏ có chữ được tô dần từ trái sang phải.
function draw(plan, { w = 160, h = 90, fps = 5 } = {}) {
  const f = createLineFinder({ w, h, fps }), end = plan.at(-1).to + 2, WHITE = [240, 240, 240];
  for (let t = 0; t < end; t += 1 / fps) {
    const rgb = new Uint8Array(w * h * 3).fill(40);
    for (const l of plan) if (t > l.from - 2 && t < l.to + 0.4) { const p = Math.max(0, Math.min(1, (t - l.from) / (l.to - l.from))); for (let y = 0; y < 8; y++) for (let x = 0; x < 120; x++) if ((x >> 1) % 3 !== 2) { const c = x < 120 * p ? l.color : WHITE, o = ((l.row ? 74 : 60) + y) * w * 3 + (20 + x) * 3; rgb[o] = c[0]; rgb[o + 1] = c[1]; rgb[o + 2] = c[2]; } }
    f.push(rgb);
  }
  return f.end();
}
const BLUE = [10, 90, 250], PINK = [250, 60, 170], GREEN = [20, 220, 70];
const song = (colors) => Array.from({ length: 10 }, (_, i) => ({ from: 3 + i * 4, to: 6.4 + i * 4, row: i % 2, color: colors[i % colors.length] }));
test('màu chữ karaoke: nhận từng câu, xanh là nam, hồng là nữ, màu thứ ba là cả hai', () => {
  const found = draw(song([BLUE, PINK, BLUE, GREEN])), r = whoSings(found);
  assert.equal(found.length, 10, JSON.stringify(found)); found.forEach((l, i) => assert.ok(Math.abs(l.from - 3 - i * 4) < 0.6));
  assert.equal(r.kind, 'song ca'); assert.deepEqual(r.lines.map((l) => l.who), [0, 1, 0, 2, 0, 1, 0, 2, 0, 1]);
  assert.equal(whoSings(draw(song([BLUE]))).kind, 'một giọng');
  assert.deepEqual([BLUE, PINK, GREEN, [255, 30, 30], [250, 250, 250]].map(sexOf), [0, 1, 2, 1, null]);
});

test('lọc chữ: bỏ cảnh quay đọc nhầm, giữ lời cả hai người dù nằm ở hai hàng, video không có chữ thì nói không rõ', () => {
  const line = (from, y, old, now) => ({ from, to: from + 3, y, x0: 10, x1: 80, old, now, n: 200 }), GRAY = [205, 206, 200], TEAL = [90, 122, 120]; // chữ màu nhạt, có thật trong một video
  const words = Array.from({ length: 14 }, (_, i) => line(10 + i * 6, i % 2 ? 75 : 83, GRAY, TEAL)), noise = [[17, [145, 137, 118], [192, 189, 176]], [57, [137, 90, 68], [176, 170, 143]], [36, [196, 178, 139], [131, 105, 72]], [40, [141, 111, 81], [217, 213, 182]]].map(([y, a, b], i) => line(31 + i * 15, y, a, b));
  assert.deepEqual(lyrics([...words, ...noise].sort((a, b) => a.from - b.from)), words);
  const two = Array.from({ length: 12 }, (_, i) => line(10 + i * 6, i % 2 ? 86 : 72, [250, 250, 250], i % 2 ? PINK : BLUE)); assert.equal(lyrics(two).length, 12);
  const scenery = [[41, 250, 178], [39, 253, 180], [75, 253, 189], [22, 220, 170], [69, 251, 186], [18, 194, 143], [72, 204, 170], [36, 186, 141], [43, 164, 211], [74, 193, 109]].map(([y, a, b], i) => line(i * 20, y, [a, a, a], [b + 20, b, b]));
  assert.equal(lyrics(scenery).length, 0); assert.equal(whoSings(scenery).kind, 'không rõ');
});

test('khớp hai bản: các đoạn giống hệt hợp âm thì nhờ lúc ca sĩ hát, lúc nghỉ mà nhận ra', () => {
  // Hai câu nhạc cứ lặp đi lặp lại, bản kia dạo đầu và kết bài đều dài hơn 16 giây. Chỉ nghe hợp âm thì khớp lệch cả đoạn cũng thấy giống.
  const make = (extra) => ({ step: 0.2, tuning: 0, chroma: Array.from({ length: (128 + extra) / 0.2 }, (_, i) => { const r = [0, 5, 7, 9][Math.floor((i * 0.2) / 2) % 4], v = new Array(12).fill(0.1); for (const k of [0, 4, 7]) v[(r + k) % 12] += 1.5; return v; }) });
  const sung = [[8, 12], [15, 17], [20, 27], [40, 44], [47, 49], [60, 71], [74, 76], [90, 95], [99, 101], [104, 116]], lines = sung.map(([from, to]) => ({ from, to })), raw = sung.flatMap(([from, to]) => Array.from({ length: to - from }, (_, k) => [from + 16 + k, 0.9, 60]));
  const far = moveNotes(raw, align(make(0), make(32))), near = moveNotes(raw, align(make(0), make(32), { lines, notes: raw }));
  assert.ok(fit(lines, near) > 0.8 && fit(lines, far) < 0.5, `${fit(lines, far)} ${fit(lines, near)}`);
});

test('khớp hai bản khác tông, khác tốc độ, có thêm đoạn dạo', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, chords = Array.from({ length: 240 }, () => { const r = Math.floor(rnd() * 12), m = rnd() < 0.5 ? 3 : 4; return [r, (r + m) % 12, (r + 7) % 12]; });
  const make = (from, speed, by) => ({ step: 0.2, tuning: 0, chroma: Array.from({ length: Math.round(((180 - from) / speed) / 0.2) }, (_, i) => { const t = from + i * 0.2 * speed, c = t < 0 ? [Math.floor(-t) % 12] : chords[Math.floor(t / 0.75)], v = new Array(12).fill(0.1); for (const k of c || []) v[(k + by) % 12] += 1.5; return v; }) });
  const there = make(0, 1, 0), here = make(-9, 0.95, 3), r = align(here, there), other = align(here, { ...there, chroma: there.chroma.map((_, i) => there.chroma[(i * 37 + 11) % there.chroma.length]) });
  assert.equal(Math.round(r.shift), 3); assert.ok(r.cover > 0.8 && r.margin > other.margin * 2, JSON.stringify({ ...r, pieces: 0, other: other.margin }));
  for (const t of [20, 80, 150]) { const [x] = toHere(r.pieces, t); assert.ok(Math.abs(x - (t + 9) / 0.95) < 0.35, `${t}: ${x}`); }
  const [n] = moveNotes([[80, 0.5, 60]], r); assert.ok(Math.abs(n[2] - 63) < 0.1);
});

test('tìm bản khác: gặp bản khớp rõ thì thôi tải, bản hát lệch chữ thì bỏ, mạng hỏng thì không nhớ là không có', async () => {
  const fs = require('fs'), os = require('os'), path = require('path'), { createPartner } = require('../lib/partner'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ban-khac-'));
  const lines = Array.from({ length: 12 }, (_, i) => ({ from: 10 + i * 6, to: 14 + i * 6, y: 80, x0: 10, x1: 90, old: [255, 255, 255], now: [10, 90, 250], n: 100 }));
  const good = lines.flatMap((l) => [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((d) => [l.from + d, 0.45, 60])), late = good.map(([t, long, m]) => [t + 3, long, m]);
  let clock = 1e9, down = [], fail = '', margin = 0.3, sing = { a: good, b: good };
  const tools = { ensure: async () => {}, ffmpeg: () => 'ffmpeg', pcm: async () => new Int16Array(1), yt: async (args) => { const id = args.at(-1).split('=').at(-1); down.push(id); if (fail) throw new Error(fail); fs.writeFileSync(args[args.indexOf('-o') + 1].replace('%(ext)s', 'm4a'), id); } };
  const thread = async (name, { lines: words, notes }) => (name === 'lines' ? { kind: 'một giọng', all: lines, lines: lines.map(({ from, to }) => ({ from, to, who: 0 })) } : { shift: 0, like: 0.7, margin, cover: 1, pieces: [{ from: 0, to: 200, pts: [[0, 0], [200, 200]] }], ...(words ? { right: fit(words, notes) } : {}) });
  const found = [['a', 'Bài Thơ - Ca sĩ A (Lyrics)'], ['b', 'Bài Thơ - Ca sĩ B']].map(([id, title]) => ({ id, title, duration: 240, views: 1000 }));
  const make = () => createPartner({ dir, tools, thread, search: async () => found, now: () => clock, splitter: { notes: async (key, file) => sing[fs.readFileSync(file, 'utf8')], cancel() {} } });
  const song = { type: 'youtube', title: 'Bài Thơ Karaoke', duration: 240 }, file = async () => 'x.mp4'; let p = make();
  let r = await p.get('not', 'k1', song, file); assert.ok(r.found && r.notes.length === good.length); assert.deepEqual(down, ['a']); // khớp rõ nên không tải bản thứ hai
  margin = 0.06; sing.a = late; down = []; r = await p.get('not', 'k2', song, file); assert.equal(r.from.id, 'b'); assert.deepEqual(down, ['a', 'b']);
  // Bài đang hát được làm ngay, không phải chờ việc làm sẵn cho bài khác.
  margin = 0.3; sing.a = good; const order = [], slow = make(), early = slow.get('not', 'k5', song, async () => { order.push('sẵn'); await new Promise((ok) => setTimeout(ok, 30)); return 'x.mp4'; }); await new Promise((ok) => setTimeout(ok, 10));
  const now = slow.get('not', 'k6', song, async () => { order.push('đang hát'); return 'x.mp4'; }, { first: true });
  assert.ok((await now).found); assert.ok((await early).found); assert.deepEqual([...new Set(order)], ['sẵn', 'đang hát']);
  // Qua bài rồi chọn lại ngay thì không nhận lỗi của lần trước.
  const old = slow.get('not', 'k7', song, async () => { await new Promise((ok) => setTimeout(ok, 30)); return 'x.mp4'; }); await new Promise((ok) => setTimeout(ok, 5)); slow.keepOnly(new Set()); const again = slow.get('not', 'k7', song, file); await assert.rejects(old); assert.ok((await again).found);
  fail = "ERROR: Sign in to confirm you're not a bot"; down = []; r = await p.get('not', 'k3', song, file); assert.equal(r.found, false); assert.deepEqual(down, ['a']); // bị từ chối thì ngừng tải luôn
  r = await p.get('loi', 'k3', song, file); assert.equal(r.how, 'cau');
  fail = ''; p = make(); assert.equal(p.cached('k3', 'not').found, false); clock += 20 * 60000; assert.equal(p.cached('k3', 'not'), null); assert.ok(p.cached('k2', 'not').found);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'ban-khac')).filter((f) => f.startsWith('tam-')), []); fs.rmSync(dir, { recursive: true, force: true });
});
test('bản đối chứng: giữ tiếng cạnh bài và dùng lại, đưa nốt ra dần khi chắc đúng, không thấy thì tìm rộng hơn, bài gần tới lượt làm trước', async () => {
  const fs = require('fs'), os = require('os'), path = require('path'), { createPartner } = require('../lib/partner'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ban-khac-')), out = path.join(dir, 'ban-khac');
  const notes = Array.from({ length: 60 }, (_, i) => [i * 2, 0.5, 60]), lines = Array.from({ length: 12 }, (_, i) => ({ from: 10 + i * 6, to: 14 + i * 6 })), found = { lyrics: [['a', 'Bài Thơ - Ca sĩ A (Lyrics)']], all: [['a', 'Bài Thơ - Ca sĩ A (Lyrics)'], ['b', 'Bài Thơ - Ca sĩ B']] };
  let down = [], asked = [], like = { a: 0.9, b: 0.9 }, from = [], slow = 0; const warmed = [];
  const tools = { ensure: async () => {}, ffmpeg: () => 'ffmpeg', pcm: async (f) => f, yt: async (args, { signal }) => { const id = args.at(-1).split('=').at(-1); down.push(id); if (slow) await new Promise((ok) => setTimeout(ok, slow)); if (signal.aborted) throw new Error('hủy'); fs.writeFileSync(args[args.indexOf('-o') + 1].replace('%(ext)s', 'm4a'), id.repeat(10)); } };
  const thread = async (name, { there, here }) => (name === 'lines' ? { kind: 'một giọng', all: lines, lines: [] } : { shift: 0, like: like[/tieng\.a|-a\./.test(there) ? 'a' : 'b'], margin: 0.3, cover: 1, right: 0.9, here, there, pieces: [{ from: 5, to: 200, pts: [[5, 0], [205, 200]] }] });
  const make = (more = {}) => createPartner({ dir, tools, thread, clock: () => 65, search: async (q, kind) => { asked.push(kind); return found[kind].map(([id, title]) => ({ id, title, duration: 240, views: 1 })); }, splitter: { notes: async (key, file, o) => { from.push(Math.round(o.from)); o.onPart(notes.slice(0, 5)); return notes; }, cancel() {}, warm: (x) => warmed.push(x) }, ...more });
  const song = { type: 'youtube', title: 'Bài Thơ Karaoke', duration: 240 }, file = async () => 'x.mp4', some = []; let p = make();
  let r = await p.get('not', 'k1', song, file, { first: true, onPart: (n) => some.push(n) });
  assert.ok(r.found); assert.deepEqual(from, [60]); assert.equal(some.length, 1); assert.deepEqual(some[0][0], [5, 0.5, 60]); assert.deepEqual(warmed, [true]); // bản kia bắt đầu sớm hơn 5 giây
  assert.deepEqual(asked, ['lyrics']); assert.equal(r.sound, 'k1.tieng.a.m4a'); assert.deepEqual(p.list().map((x) => [x.key, x.bytes]), [['k1', 10]]);
  // Mở lại phần mềm thì tiếng còn nguyên, học lại không phải tải.
  p = make(); p.forget('k1', 'not'); down = []; r = await p.get('not', 'k1', song, file); assert.ok(r.found); assert.deepEqual(down, []);
  assert.ok(p.remove('k1')); assert.deepEqual(p.list(), []); assert.ok(p.cached('k1', 'not').found); // xóa bài thì nốt đã ghi vẫn còn
  // Bản đầu không giống: tìm thêm, không tải lại bản đã xem. Chỉ hơi giống thì không đưa nốt ra trước.
  like.a = 0.2; like.b = 0.7; asked = []; down = []; some.length = 0; r = await p.get('not', 'k2', song, file, { first: true, onPart: (n) => some.push(n) }); assert.equal(r.from.id, 'b'); assert.deepEqual([asked, down, some], [['lyrics', 'all'], ['a', 'b'], []]);
  // Làm sẵn mỗi lúc hai bài, bài gần tới lượt trước. Bỏ bài giữa chừng thì không để lại file dở.
  like.a = 0.9; slow = 25; down = []; const began = [], queue = ['q3', 'q2', 'q1', 'q0'], q = make({ rank: (k) => +k[1] }), all = queue.map((k) => q.get('not', k, song, async () => { began.push(k); return 'x.mp4'; }).catch(() => null)); await new Promise((ok) => setTimeout(ok, 8)); q.keepOnly(new Set(['q3', 'q0'])); assert.ok(!q.remove('q3')); await Promise.all(all);
  // Đang ghi nốt thì bị bỏ, rồi bài bị xóa ngay: không để lại tiếng của bản đối chứng. Không bị xóa thì tiếng được giữ cho lần sau.
  for (const [key, removed] of [['x1', true], ['x2', false]]) {
    let started, stop; const begun = new Promise((ok) => { started = ok; }), s = make({ splitter: { notes: () => { started(); return new Promise((_ok, no) => { stop = no; }); }, cancel: () => setTimeout(() => stop(new Error('hủy')), 5), warm() {} } });
    const job = s.get('not', key, song, file).catch(() => null); await begun; s.keepOnly(new Set()); if (removed) s.leave(key); await job;
    assert.equal(s.list().some((x) => x.key === key), !removed);
  }
  assert.ok(q.cached('q3', 'not') && q.cached('q0', 'not') && !q.cached('q1', 'not') && q.idle()); assert.deepEqual(fs.readdirSync(out).filter((f) => f.startsWith('tam-')), []);
  fs.rmSync(dir, { recursive: true, force: true });
});
test('đổi giờ giữa hai bản: đi rồi về ra đúng chỗ cũ', () => {
  const pieces = [{ from: 100, to: 200, pts: [[100, 60], [200, 160]] }, { from: 10, to: 60, pts: [[10, 0], [60, 55]] }];
  for (const t of [12, 40, 130]) assert.ok(Math.abs(toHere(pieces, toThere(pieces, t))[0] - t) < 1e-6); assert.equal(toThere(pieces, 0), 0); assert.equal(toThere(pieces, 80), 60);
});
test('tên bài có chữ lạ vẫn nhận ra, bài khác của cùng ca sĩ thì không', () => {
  assert.ok(alike('Con Đường Xưa Em Đi Karaoke Song Ca Nhạc Sống 2023 | Trọng Hiếu', 'Con Đường Xưa Em Đi - Quang Lê (Official Lyrics)') > 0.8);
  assert.ok(alike('Căn Nhà Màu Tím Karaoke Nhạc Sống Beat Bm | Tuấn Cò', 'Căn Nhà Màu Tím - Lệ Quyên') > 0.8);
  assert.ok(alike('Như Quỳnh - Duyên Phận', 'Như Quỳnh - Người Tình Mùa Đông') < 0.5); assert.ok(alike('Như Quỳnh - Duyên Phận', 'Duyên Phận | Ngọc Lạ') > 0.8);
  // Ca sĩ không có trong danh sách: chưa biết phần nào là tên bài thì phải thử cả hai cách hiểu, hoặc nhận ra nhờ tên kênh.
  const song = { id: 'x', title: 'Ca Sĩ Lạ - Duyên Phận Karaoke', duration: 240 }, at = (id, title, views, channel = '') => ({ id, title, views, channel, duration: 240 });
  const list = [at('a', 'Ca Sĩ Lạ - Mùa Đông', 9e6), at('b', 'Ca Sĩ Lạ - Mùa Thu', 8e6), at('c', 'Ca Sĩ Lạ - Mùa Hạ', 7e6), at('d', 'Duyên Phận - Người Khác', 1e3)];
  assert.ok(sung(song, list).slice(0, 2).some((s) => s.id === 'd'));
  // Tên bài chỉ có một chữ.
  const short = sung({ id: 'x', title: 'Ca Sĩ Lạ - Nợ', duration: 240 }, [...list.slice(0, 3), at('n', 'Nợ - Người Khác', 1e3), at('m', 'Ca Sĩ Lạ - Nợ (Lyrics)', 10)]).map((s) => s.id);
  assert.equal(short[0], 'm'); assert.ok(short.slice(0, 3).includes('n'));
  assert.deepEqual(sung(song, list.map((s) => ({ ...s, channel: s.id === 'd' ? 'Người Khác Official' : 'Ca Sĩ Lạ Official' }))).map((s) => s.id), ['d']);
});
test('phân biệt video bị gỡ với lúc YouTube tạm từ chối', () => {
  const { gone, blocked } = require('../lib/refusal');
  for (const m of ['Video unavailable. This video is not available', 'Private video. Sign in if you have been granted access', 'The uploader has not made this video available in your country', 'Sign in to confirm your age', 'This video has been removed by the uploader', "Join this channel to get access to members-only content"]) assert.ok(gone(m), m);
  for (const m of ['HTTP Error 503: Service Unavailable', 'Requested format is not available', 'Unable to download webpage: timed out', "Video unavailable. This content isn't available, try again later. The current session has been rate-limited by YouTube"]) assert.ok(!gone(m), m);
  assert.ok(blocked("Sign in to confirm you're not a bot") && blocked("This content isn't available, try again later") && !blocked('Private video'));
});
