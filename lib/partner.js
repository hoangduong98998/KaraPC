// Tìm một bản khác của bài đang hát để học từ nó:
// - bài karaoke không lời: tìm bản có ca sĩ, chỉ tải tiếng, lấy từng nốt ca sĩ hát để chấm điểm.
// - thi hát chung một bài: xem câu nào của nam, câu nào của nữ theo màu chữ. Bài một giọng thì xem bản song ca chia ra sao.
// Hai bản được khớp với nhau theo phần nhạc, nên khác tông, khác tốc độ hay khác đoạn dạo vẫn dùng được.
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const { query, sung, duets, isDuet } = require('./titles');
const MINUTE = 60 * 1000, DAY = 24 * 60 * MINUTE, KEEP = 90 * DAY, RETRY = 2 * DAY; // không có bản nào khớp thì hai ngày sau tìm lại
const SOON = 15 * MINUTE, REST = 45 * MINUTE; // SOON: hỏng vì mạng thì lát nữa thử lại. REST: YouTube từ chối vì tải nhiều quá thì nghỉ, để bài người dùng chọn còn tải được
const { blocked, gone } = require('./refusal');
const { tr } = require('./lang');
const LIKE = 0.6, SURE = 0.045, COVER = 0.6; // phần nhạc giống nhau tới mức nào thì đáng xem tiếp
// Các mức dưới đây chọn theo 10 bài thật, mỗi bài 3 bản, và 153 cặp cố ý ghép sai bài. Ghép sai bài thì margin không quá 0,13, mức trùng chữ không quá 0,27.
const CLEAR = 0.15, FIT = 0.3, WORDS = 8; // CLEAR: chỉ nghe nhạc cũng chắc là đúng bài. FIT: ca sĩ hát trùng với chữ trên hình. WORDS: đọc được ít nhất chừng này câu thì mới so chữ
const sameTrack = (m) => m.like >= 0.8 && m.margin >= 0.22; // cùng một bản phối (beat gốc): chắc chắn khớp, không cần so chữ
const right = (m, fit = FIT) => sameTrack(m) || (m.right === undefined ? m.margin >= CLEAR : m.right >= fit);
const LINES = 0.4; // so chữ với chữ thì trùng rõ hơn so chữ với giọng hát, nên đòi mức cao hơn
const soon = (tried) => tried.some((x) => x.message && !gone(x.message)); // có bản hỏng vì lý do tạm thời thì lát nữa thử lại

// signal: bỏ việc giữa chừng. Luồng phụ tự tắt ffmpeg của nó, để file bài được thả ra và xóa được ngay.
const threads = new Set(); let slowly = false; // slowly: máy đang đuối sức, việc ngầm nhường cho hình đang chiếu
const inThread = (name, args, signal) => new Promise((ok, no) => {
  const w = new Worker(path.join(__dirname, 'listen-worker.js'), { workerData: { name, ...args } });
  threads.add(w); w.once('exit', () => threads.delete(w)); if (slowly) w.postMessage({ slow: true });
  signal?.addEventListener('abort', () => { no(new Error(tr('Đã hủy.'))); w.postMessage('stop'); setTimeout(() => w.terminate(), 400); }, { once: true });
  w.on('message', ({ result, error }) => { if (error) no(new Error(tr(error))); else ok(result); w.terminate(); });
  w.on('error', no);
});
const sameSong = (m) => m.like >= LIKE && m.margin >= SURE && m.cover >= COVER;

// clock: bài đang hát ở giây nào, để lấy nốt quanh chỗ đó trước. rank: bài đứng thứ mấy trong hàng chờ, bài gần tới lượt làm trước.
function createPartner({ dir, tools, search, splitter, rate = 11025, thread = inThread, now = Date.now, clock = () => 0, rank = () => 0, onChange = () => {}, onLog = () => {} }) {
  const out = path.join(dir, 'ban-khac'), jobs = new Map(), lane = (most) => ({ line: [], busy: new Set(), most }), lanes = { not: lane(2), loi: lane(1) }; // most: làm sẵn cho mấy bài cùng lúc. Bài đang hát thì luôn được làm ngay
  fs.mkdirSync(out, { recursive: true });
  // Tiếng của bản đối chứng (<mã bài>.tieng.<mã video>.m4a) sống cùng với bài, shelf.js quyết định khi nào xóa.
  const isSound = (f) => f.includes('.tieng.') && !f.startsWith('tam-');
  for (const f of fs.readdirSync(out)) { const at = path.join(out, f); try { if (!isSound(f) && (!f.endsWith('.json') || now() - fs.statSync(at).mtimeMs > KEEP)) fs.rmSync(at, { force: true }); } catch { /* lần sau dọn tiếp */ } }
  const at = (key, kind) => path.join(out, `${key}.${kind}.json`), soundsOf = (key) => fs.readdirSync(out).filter((f) => f.startsWith(`${key}.tieng.`));
  const known = new Map();
  function cached(key, kind) {
    const id = `${key}.${kind}`;
    if (!known.has(id)) { try { known.set(id, JSON.parse(fs.readFileSync(at(key, kind), 'utf8'))); } catch { known.set(id, null); } }
    const r = known.get(id);
    return r && (!r.until || now() < r.until) ? r : null;
  }
  // hold: kết quả chỉ dùng tạm trong chừng ấy thời gian rồi tìm lại
  function keep(key, kind, r, hold = 0) { const all = { at: now(), ...(hold ? { until: now() + hold } : {}), ...r }; known.set(`${key}.${kind}`, all); fs.writeFileSync(at(key, kind), JSON.stringify(all)); return all; }

  // Các câu chữ trong hình của bài đang hát. Cả hai việc đều cần nên chỉ đọc một lần. Đọc hình tốn nhiều sức máy, nên các bài làm sẵn lần lượt từng bài.
  const reading = new Map(); let turn = Promise.resolve();
  function words(job) {
    const { key } = job, hit = cached(key, 'chu'); if (hit) return Promise.resolve(hit);
    if (!reading.has(key)) {
      const stop = new AbortController(), read = async () => { const file = await job.file(); await tools.ensure(); check(job); if (stop.signal.aborted) throw new Error(tr('Đã hủy.')); return keep(key, 'chu', { found: true, ...(await thread('lines', { ffmpeg: tools.ffmpeg(), file, duet: isDuet(job.song.title) }, stop.signal)) }); };
      const work = (job.first ? read() : turn.then(read)).finally(() => { if (reading.get(key)?.work === work) reading.delete(key); });
      if (!job.first) turn = work.catch(() => {});
      reading.set(key, { work, stop });
    }
    return reading.get(key).work;
  }
  // Tải một bản để so. sound: chỉ cần tiếng. Tiếng đã tải cho bài này rồi thì dùng lại.
  let quiet = 0; // YouTube vừa từ chối: tới lúc này mới tải tiếp
  async function fetchCopy(job, id, sound) {
    const old = sound && soundsOf(job.key).find((f) => f.startsWith(`${job.key}.tieng.${id}.`)); if (old) return path.join(out, old);
    if (now() < quiet) throw new Error(tr('YouTube đang hạn chế lượt tải, lát nữa tìm tiếp.'));
    const tmp = `tam-${job.kind}-${job.key}-${id}`, name = path.join(out, tmp);
    const load = (more) => tools.yt(['--no-mtime', '--retries', '3', '--match-filters', '!is_live', '--max-filesize', '200M', ...more, '-f', sound ? 'ba[ext=m4a]/ba/b[height<=480]' : 'b[height<=480][ext=mp4]/bv*[height<=480][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=480]+ba/b', '--merge-output-format', 'mp4',
      ...(tools.ffmpeg() ? ['--ffmpeg-location', tools.ffmpeg()] : []), '-o', `${name.replace(/%/g, '%%')}.%(ext)s`, '--', `https://www.youtube.com/watch?v=${id}`], { signal: job.abort.signal });
    const got = () => fs.readdirSync(out).find((f) => f.startsWith(`${tmp}.`) && !/\.(part|ytdl)$/.test(f));
    try {
      // Hỏi một nguồn cho nhanh, không được thì hỏi như mặc định của yt-dlp.
      try { await load(['--extractor-args', 'youtube:player_client=visionos;skip=hls,dash,translated_subs']); } catch (e) { if (job.abort.signal.aborted || blocked(e.message) || gone(e.message)) throw e; }
      if (!got()) await load([]);
    } catch (e) { if (blocked(e.message)) quiet = now() + REST; throw e; }
    const file = got(); if (!file) throw new Error(tr('Không tải được bản để so.'));
    return path.join(out, file);
  }
  const drop = (job) => { for (const f of fs.readdirSync(out)) if (f.startsWith(`tam-${job.kind}-${job.key}-`)) { try { fs.rmSync(path.join(out, f), { force: true }); } catch { /* lần mở sau dọn */ } } };
  // Giữ tiếng của bản đối chứng cạnh bài, để lần sau khỏi tải lại.
  function keepSound(job, x) {
    if (job.gone) return null; // bài đã bị xóa trong lúc việc này chưa kịp dừng
    const name = `${job.key}.tieng.${x.id}${path.extname(x.file)}`;
    for (const f of soundsOf(job.key)) if (f !== name) { try { fs.rmSync(path.join(out, f), { force: true }); } catch { /* đang đọc, để lại */ } }
    try { if (path.basename(x.file) !== name) fs.renameSync(x.file, path.join(out, name)); return name; } catch (e) { onLog('chưa giữ được tiếng bản đối chứng', { message: e.message }); return null; }
  }
  const say = (job, text) => { job.text = text; onChange(job.key); };
  const check = (job) => { if (job.abort.signal.aborted) throw new Error(tr('Đã hủy.')); };

  async function findNotes(job) {
    const { song } = job, { moveNotes, toThere } = await import('./align.mjs'), from = now(), took = {}, lap = (k) => { took[k] ??= +((now() - from) / 1000).toFixed(1); };
    say(job, tr('Đang tìm bản có ca sĩ'));
    await tools.ensure();
    splitter.warm?.(true);
    // Nghe bài này và đọc chữ trên hình ngay trong lúc tìm và tải bản kia, để bản kia vừa về là so được.
    const mine = job.file().then((f) => tools.pcm(f, rate)), text = words(job).then((r) => { lap('đọc chữ'); return r.all; }, () => []); mine.catch(() => {});
    const q = query(song.title), seen = new Set(), tried = []; let here = null, last = null;
    // Nghe phần nhạc của một bản. Đáng xem tiếp thì trả về bản đó.
    const look = async (s) => {
      try {
        const file = await fetchCopy(job, s.id, true); check(job); lap('tải');
        const there = await tools.pcm(file, rate); here ??= await mine; check(job);
        const m = await thread('match', { here, there }, job.abort.signal); here = m.here; check(job); lap('so nhạc');
        tried.push({ id: s.id, title: s.title, like: m.like, margin: m.margin, cover: m.cover, shift: m.shift });
        return sameSong(m) ? { ...s, file, m } : null;
      } catch (e) { check(job); tried.push({ id: s.id, message: e.message.slice(0, 200) }); return null; }
    };
    // Lấy nốt ca sĩ hát rồi so với chữ trên hình.
    const learn = async (x) => {
      // Nghe nhạc đã thấy khớp thì lấy nốt luôn, chữ trên hình để kiểm lại sau. Chỉ hơi giống thì phải có chữ mới biết đúng hay sai.
      if (!right(x.m) && (await text).length < WORDS) return null;
      check(job); say(job, tr('Đang ghi lại từng nốt ca sĩ hát')); if (right(x.m)) last = x;
      job.where = (t) => toThere(x.m.pieces, t);
      // Cùng một bản phối thì chắc chắn đúng: nghe được tới đâu đưa ra tới đó.
      const onPart = (raw) => { if (sameTrack(x.m) && !job.abort.signal.aborted) { lap('có nốt đầu'); job.onPart?.(moveNotes(raw, x.m)); } };
      let raw; try { raw = await splitter.notes(job.key, x.file, { first: job.first, from: job.where(clock(job.key)), onPart }); } catch (e) { check(job); tried.push({ id: x.id, message: e.message.slice(0, 200) }); return null; }
      check(job); lap('tách giọng');
      // Biết ca sĩ hát lúc nào rồi thì khớp lại lần nữa cho sát với chữ trên hình.
      const own = await text, read = own.length >= WORDS, m = read ? await thread('match', { here, there: x.m.there, lines: own, notes: raw }) : x.m, notes = moveNotes(raw, m); check(job); lap('xong');
      onLog('bản có ca sĩ', { key: job.key, xem: x.title, notes: notes.length, right: m.right, tried, took });
      if (notes.length < 30 || !right(m)) { if (last === x) last = null; return null; }
      return keep(job.key, 'not', { found: true, from: { id: x.id, title: x.title, channel: x.channel }, shift: m.shift, notes, sound: keepSound(job, x) });
    };
    try {
      // Tải từng bản một, gặp bản khớp rõ thì dùng luôn: tải ít thì nhanh, và YouTube không chặn. Các bản chỉ hơi giống thì để xem sau.
      // Không bản nào được thì mới tìm rộng hơn.
      for (const [kind, most] of [['lyrics', 3], ['all', 2]]) {
        const list = sung(song, await search(q, kind, 12)).filter((s) => !seen.has(s.id)).slice(0, most), maybe = []; check(job); lap('tìm');
        if (list.length && !here) say(job, tr('Đang so phần nhạc với bản có ca sĩ'));
        for (const s of list) { seen.add(s.id); const x = await look(s); if (!x) continue; if (x.m.margin < CLEAR) maybe.push(x); else { const r = await learn(x); if (r) return r; } }
        for (const x of maybe.sort((a, b) => b.m.margin * b.m.cover - a.m.margin * a.m.cover)) { const r = await learn(x); if (r) return r; }
        if (now() < quiet) break;
      }
      onLog('không có bản có ca sĩ nào khớp', { key: job.key, tried });
      return keep(job.key, 'not', { found: false }, soon(tried) ? SOON : RETRY);
    } finally { if (job.abort.signal.aborted && last) keepSound(job, last); drop(job); } // qua bài giữa chừng: tiếng đã tải thì giữ cho lần sau
  }

  // Trả về { found, how: 'mau' | 'songca' | 'cau', lines: [{ from, to, who }], from }
  async function findLines(job) {
    const { song } = job, { moveLines } = await import('./align.mjs'), file = await job.file(), ffmpeg = tools.ffmpeg();
    await tools.ensure(); check(job);
    say(job, tr('Đang xem lời nam, lời nữ theo màu chữ'));
    const own = await words(job).catch((e) => ({ kind: 'không rõ', all: [], lines: [], message: e.message })); check(job);
    onLog('đọc màu chữ', { key: job.key, kind: own.kind, lines: own.all.length, colors: own.colors, message: own.message });
    if (own.kind === 'song ca') return keep(job.key, 'loi', { found: true, how: 'mau', sure: own.sure, lines: own.lines });
    const mine = { found: own.lines.length > 5, how: 'cau', lines: own.lines };
    if (song.type !== 'youtube' && !song.title) return keep(job.key, 'loi', mine, own.message ? SOON : 0);
    let lost = !!own.message; // có bước hỏng vì mạng, kết quả này chỉ là tạm
    say(job, tr('Đang tìm bản song ca của bài này'));
    const list = duets(song, await search(`${query(song.title)} karaoke song ca`, 'all', 15).catch(() => { lost = true; return []; })).slice(0, 3), tried = []; check(job);
    let here = null;
    try {
      for (const s of list) {
        try {
          const copy = await fetchCopy(job, s.id, false); check(job);
          const r = await thread('lines', { ffmpeg, file: copy, duet: true }, job.abort.signal); check(job);
          if (r.kind !== 'song ca') { tried.push({ id: s.id, title: s.title, kind: r.kind, lines: r.all.length }); continue; }
          here ??= await tools.pcm(file, rate);
          const both = own.all.length >= WORDS && r.lines.length >= WORDS, m = await thread('match', { here, there: await tools.pcm(copy, rate), ...(both ? { lines: own.all, notes: r.lines.map((l) => [l.from, l.to - l.from, 0]) } : {}) }), lines = sameSong(m) && right(m, LINES) ? moveLines(r.lines, m) : [];
          here = m.here; tried.push({ id: s.id, title: s.title, kind: r.kind, like: m.like, margin: m.margin, cover: m.cover, lines: lines.length, right: m.right });
          if (lines.length > 5) { onLog('chia theo bản song ca', { key: job.key, tried }); return keep(job.key, 'loi', { found: true, how: 'songca', sure: r.sure, lines, from: { id: s.id, title: s.title } }); }
        } catch (e) { check(job); tried.push({ id: s.id, message: e.message.slice(0, 200) }); }
      }
    } finally { drop(job); }
    onLog('không thấy bản song ca', { key: job.key, tried });
    return keep(job.key, 'loi', mine, lost || soon(tried) ? SOON : 7 * RETRY);
  }

  function next(lane) {
    lane.line.sort((a, b) => b.first - a.first || rank(a.key) - rank(b.key));
    while (lane.line.length && (lane.line[0].first || lane.busy.size < lane.most)) run(lane, lane.line.shift());
  }
  async function run(lane, job) {
    lane.busy.add(job);
    try { check(job); job.ok(await (job.kind === 'not' ? findNotes(job) : findLines(job))); } catch (e) { job.no(e); }
    lane.busy.delete(job); if (jobs.get(job.id) === job) jobs.delete(job.id);
    onChange(job.key); next(lane);
  }
  return {
    cached,
    // kind: 'not' là các nốt ca sĩ hát, 'loi' là câu nào của ai. file: hàm trả về file của bài đang hát (chờ tải xong nếu cần).
    // onPart: nhận dần các nốt nghe được, khi chưa xong cả bài.
    get(kind, key, song, file, { first = false, onPart = null } = {}) {
      const hit = cached(key, kind);
      if (hit) return Promise.resolve(hit);
      const id = `${key}.${kind}`, lane = lanes[kind]; let job = jobs.get(id);
      if (job?.abort.signal.aborted) job = null; else if (job) job.gone = false; // việc cũ vừa bị hủy vì qua bài
      if (!job) {
        job = { id, kind, key, song, file, first, text: '', abort: new AbortController() };
        job.done = new Promise((ok, no) => Object.assign(job, { ok, no })); job.done.catch(() => {});
        jobs.set(id, job); lane.line.push(job);
      }
      if (onPart) job.onPart = onPart;
      if (first) {
        for (const x of jobs.values()) if (x.key !== key) x.first = false; // chỉ bài đang hát được ưu tiên, việc tách giọng cho bài khác sẽ nhường chỗ
        job.first = true; if (lane.busy.has(job) && kind === 'not') splitter.hurry?.('not-' + key);
      }
      next(lane);
      return job.done;
    },
    // Người hát tua tới chỗ khác: lấy nốt ở chỗ đó trước.
    hint(key, time) { const job = jobs.get(`${key}.not`); if (job?.where) splitter.hint?.('not-' + key, job.where(time)); },
    idle: () => !jobs.size,
    slow(on) { slowly = on; for (const w of threads) w.postMessage({ slow: on }); },
    forget(key, kind) { known.delete(`${key}.${kind}`); fs.rmSync(at(key, kind), { force: true }); }, // để tìm lại từ đầu
    text: (key, kind) => jobs.get(`${key}.${kind}`)?.text || '',
    // Chỉ bỏ việc của các bài không còn ai cần.
    keepOnly(keys) {
      for (const [key, { stop }] of [...reading]) if (!keys.has(key)) { reading.delete(key); stop.abort(); }
      for (const job of [...jobs.values()]) if (!keys.has(job.key)) { job.abort.abort(); if (job.kind === 'not') splitter.cancel('not-' + job.key); const { line } = lanes[job.kind]; if (line.includes(job)) { line.splice(line.indexOf(job), 1); jobs.delete(job.id); job.no(new Error(tr('Đã hủy.'))); } }
    },
    // Tiếng của các bản đối chứng đang giữ: mã bài, dung lượng và lần dùng gần nhất.
    list() {
      const all = {};
      for (const f of fs.readdirSync(out)) if (isSound(f)) { const key = f.slice(0, f.indexOf('.tieng.')); try { const s = fs.statSync(path.join(out, f)), x = all[key] ??= { key, bytes: 0, used: 0 }; x.bytes += s.size; x.used = Math.max(x.used, s.mtimeMs); } catch { /* vừa bị xóa */ } }
      return Object.values(all);
    },
    touch(key) { for (const f of soundsOf(key)) { try { fs.utimesSync(path.join(out, f), now() / 1000, now() / 1000); } catch { /* đang bận, lần sau */ } } },
    // Bài vừa bị xóa: việc đang dở của bài đó đừng để lại tiếng nữa.
    leave(key) { const job = jobs.get(`${key}.not`); if (job) job.gone = true; },
    // Xóa tiếng, giữ các nốt đã ghi (vài chục KB) để hát lại bài đó khỏi phải tìm. Trả về false khi còn đang dùng.
    remove(key) { if (jobs.has(`${key}.not`)) return false; let ok = true; for (const f of soundsOf(key)) { try { fs.rmSync(path.join(out, f), { force: true }); } catch { ok = false; } } return ok; },
  };
}
module.exports = { createPartner, inThread, sameSong, right, CLEAR, WORDS };
