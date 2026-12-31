const { app, BaseWindow, WebContentsView, ipcMain, screen, dialog, shell, session, nativeTheme, clipboard, powerSaveBlocker } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { createServer } = require('./lib/server');
const { parseLink } = require('./lib/links');
const { createTools } = require('./lib/tools');
const { createDownloader } = require('./lib/downloader');
const { createBackdrop } = require('./lib/backdrop');
const { createStrain } = require('./lib/strain');
const { createAwake } = require('./lib/awake');
const { chooseCard, cardInUse } = require('./lib/graphics');
const { createAdvice, createSearch, createSuggest, KINDS } = require('./lib/search');
const { createQueue } = require('./lib/queue');
const { pair, both, chose } = require('./lib/people');
const { createRemote, newToken } = require('./lib/remote');
const { lanAddresses } = require('./lib/net');
const { createLibrary, matches } = require('./lib/library');
const { createShelf, KEEPS, ROOMS } = require('./lib/shelf');
const { openStore } = require('./lib/store');
const { createSounds } = require('./lib/sounds');
const { analyze, RATE } = require('./lib/harmony');
const { createSplitter } = require('./lib/split');
const { createPartner } = require('./lib/partner');
const { createHearing } = require('./lib/hear');
const { certificateFor } = require('./lib/certificate');
const { isBacking, isSinger } = require('./lib/titles');
const { createRecordings } = require('./lib/record');
const { createDuel } = require('./lib/duel');
const { keyOf, pickStage, pickControl } = require('./lib/displays');
const { createFolder, VIDEO, AUDIO } = require('./lib/folder');
const { createConverter } = require('./lib/converter');
const { measure, gainFor } = require('./lib/loudness');
const { shiftFor } = require('./lib/tone');
const backup = require('./lib/backup');
const place = require('./lib/place');
const { about, latest, PAGES } = require('./lib/about');
const { createUpdater } = require('./lib/update');
const { tr, setLang, getLang, guess } = require('./lib/lang');

const SELFTEST = process.argv.some((a) => a.startsWith('--selftest'));
const APP_REFERER = 'https://com.karapc.desktop/';
const APP_ID = 'com.karapc.desktop';
const LOGO = path.join(__dirname, 'ui', 'logo.ico');
const WALL = 'VpGp3TE4Lck'; // video nền màn hình chờ
const HOURS_12 = 12 * 60 * 60 * 1000, REST = 6 * 60 * 60 * 1000; // REST: nghỉ hát lâu hơn chừng này thì sang buổi mới
const NEXT_CARD = 4000; // thời gian hiện thẻ "Bài tiếp theo" để chuyền micro
const SCORE_CARD = 9000; // thời gian hiện điểm trước khi sang bài kế tiếp
const CHECK = 25000; // hết bài mà bản đối chứng chưa xong thì đợi thêm chừng này
const FINAL_CARD = 14000; // thời gian hiện kết quả cuộc thi
const SCORE_ALONE = 20000; // hết hàng chờ thì điểm được hiện lâu hơn
const MIN_FREE = 2e9; // ngừng tải sẵn khi ổ đĩa còn dưới 2 GB
const BAR = 36; // chiều cao thanh tiêu đề, khớp với hàng đầu tiên trong ui/control.css
const BACKS = { tron: '#181818', ruou: '#21090e', dem: '#0b1524', ngoc: '#0a1c18', den: '#170d0c', loa: '#17191c', song: '#131622', trong: '#1c1209' }; // kiểu nền tối và màu thanh tiêu đề, khớp với --bar trong ui/control.css và ui/nen.css
const LIGHTS = { trang: '#e9e7e2', dao: '#f6dfdd', troi: '#d8e8f4', com: '#e0ebcd', giay: '#e8dcc4', gach: '#e6decf', khuong: '#ebe4d5', mai: '#f3e7c8' }; // kiểu nền sáng
const barColors = ({ theme, nen }) => (theme === 'sang' ? { color: LIGHTS[nen] || LIGHTS.trang, symbolColor: '#171717' } : { color: BACKS[nen] || BACKS.tron, symbolColor: '#f4f4f4' });
// Giao diện đang hiện: 'may' là theo Windows, nên phải hỏi Windows đang để sáng hay tối.
function lookNow() {
  const source = { sang: 'light', toi: 'dark' }[settings.theme] || 'system';
  if (nativeTheme.themeSource !== source) nativeTheme.themeSource = source;
  const theme = nativeTheme.shouldUseDarkColors ? 'toi' : 'sang';
  return { theme, nen: theme === 'sang' ? settings.light : settings.back };
}

// Nơi chứa công cụ, cài đặt, danh sách bài, và cả bài đã tải nếu người dùng không chọn chỗ khác: %APPDATA%\KaraPC
app.setPath('userData', path.join(process.env.KARA_APPDATA || app.getPath('appData'), 'KaraPC')); // KARA_APPDATA: để thử mà không đụng tới bài và điểm thật
const RESULT_DIR = path.join(app.isPackaged ? app.getPath('userData') : __dirname, 'ket-qua'); // nhật ký, để tìm lỗi
const RESULT_FILE = path.join(RESULT_DIR, 'ket-qua-thu.json');
const UPDATE_FROM = (process.env.KARA_APPDATA && process.env.KARA_CAP_NHAT) || ''; // máy chủ giả để thử phần tự cập nhật, chỉ có tác dụng khi đang thử
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.quit();
chooseCard({ app, dir: app.getPath('userData'), version: about.version, onLog: (...a) => log(...a) });

let win, stageWin, control, stage, server, origin, tools, downloader, search, suggest, hearing, remote, library, sounds, splitter, partner, recordings, shelf, folder, converter, advise, updater, backdrop, strain, awake;
let turn = 0; // tăng mỗi lần đổi bài, để kết quả của bài cũ đến muộn không chen vào
let nextTimer = null;
let leaving = false; // Windows đang tắt máy hoặc đăng xuất: không cài lúc này, kẻo bị ngắt giữa chừng
let comeBack = false; // bấm "Cập nhật ngay": cài xong thì mở lại phần mềm
let startNow = null; // bài kế tiếp đang chờ sau thẻ điểm hoặc thẻ "Bài tiếp theo"
let scoreUntil = 0; // điểm đang hiện một mình trên màn hình tới lúc này
let owed = 0; // lượt mở bài (turn) còn chờ bản đối chứng, giọng hát được thu tạm từ đầu để chấm bù
const late = new Map(); // các lượt hát đã xong mà bản đối chứng chưa về: số lượt → điểm đã ghi, để chấm lại sau
let held = null; // bài đang phải đợi: { kind: 'split' | 'score', free: thôi không đợi nữa }
let live = null; // điểm đang tính của bài hiện tại, bảng điều khiển gửi sang mỗi nửa giây
let rect = { x: 0, y: 0, width: 640, height: 360 };
let refererMode = 'loopback'; // đổi sang 'appid' nếu YouTube báo lỗi 153
let loaded = null; // nội dung đang nằm trong khối chiếu
let stageLoads = 0;
let settings = {}; // { stageKey, token, tokenAt, sessionAt, address, showQr, scoring, liveScore, level, autoFx, fxVolume, lane, autoSplit, voiceLevel, splitWith, record, mix, keepHours, roomGB, folder, store, fair, even, lag, speaker, ticker, mood, theme, guest, pin }
let home = null; // chỗ cũ của cửa sổ điều khiển khi phải nhường màn hình cho hình chiếu
let status = { state: 'idle', time: 0, duration: 0 };
const state = {
  mode: 'single', displays: [], stageDisplay: null, stageTarget: null, now: null, message: '', download: null,
  videos: { count: 0, bytes: 0, last: 0 }, key: 0, rate: 100, voice: null, folder: { path: '', count: 0, busy: false, missing: false }, lists: [], version: app.getVersion(), setup: '', recordings: [], duel: null, volume: 100, round: 0, options: {}, board: [], names: [], scored: 0, hearing: null, sounds: [], about, look: { theme: 'toi', nen: 'den' }, update: { step: '', version: '', percent: 0 }, store: { path: '', own: false, missing: false, moving: null }, phone: { url: '', addresses: [], port: 0, secure: 0, count: 0, showQr: false },
};
const queue = createQueue({ onChange: () => { pushState(); sendInfo(); } });
const duel = createDuel({ onChange: () => { pushState({ duel: duel.view() }); toStage({ name: 'duel', duel: duel.view() }); } });
const results = { startedAt: new Date().toISOString(), versions: process.versions.electron, tests: {}, log: [] };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : lo));
function log(event, data) {
  results.log.push({ at: new Date().toISOString(), event, ...data });
  if (results.log.length > 400) results.log.shift();
  save();
}
function save() {
  try {
    fs.mkdirSync(RESULT_DIR, { recursive: true });
    fs.writeFileSync(RESULT_FILE, JSON.stringify(results, null, 2));
  } catch (e) { console.error('Không ghi được kết quả:', e.message); }
}
const settingsFile = () => path.join(app.getPath('userData'), 'cai-dat.json');
let kept = null; // cài đặt của bạn, giữ nguyên trong lúc tự kiểm tra
let settingsBook = null;
function saveSettings(patch) {
  Object.assign(settings, patch);
  settingsBook.save(kept ? { ...kept, splitWith: settings.splitWith } : settings);
}

// ---------- Gửi trạng thái tới giao diện, màn hình chiếu và điện thoại ----------
function songView(i) {
  const changing = i.type === 'file' ? converter?.progress(library.keyOf(i)) ?? null : null, cached = i.type === 'file' ? changing === null : !!downloader?.cached(i.id), split = splitView(i);
  return { ...split, guide: guideText(i), noVoice: i.noVoice, qid: i.qid, type: i.type, id: i.id, title: i.title, channel: i.channel, duration: i.duration, by: i.by, by2: i.by2, who: chose(i), favorite: library.isFavorite(i), ready: cached, percent: cached ? 100 : changing ?? downloader?.progress(i.id) ?? null, failed: !!i.failed };
}
const queueView = () => queue.list().map(songView);
const nowView = () => {
  const key = state.now && library.keyOf(state.now);
  return state.now && { ...state.now, ...splitView(state.now), guide: guideText(state.now), who: chose(state.now), key: library.get(key) ? key : null, favorite: library.isFavorite(state.now) };
};
// tapes: các lượt hát còn cần bản thu tạm để chấm bù.
const wholeState = () => ({ ...state, tapes: [...(state.now && owed === turn ? [state.round] : []), ...late.keys()], now: nowView(), queue: queueView(), visual: canDraw(), voiceWish: settings.voiceLevel });
function pushState(patch = {}) {
  Object.assign(state, patch);
  if (control && !control.webContents.isDestroyed()) control.webContents.send('state', wholeState());
  remote?.push();
}
const canDraw = () => loaded?.type !== 'youtube'; // không vẽ đè lên trình phát chính thức của YouTube
const toStage = (cmd) => { if (stage && !stage.webContents.isDestroyed()) stage.webContents.send('stage-command', cmd); };
// Tên bài hiện tại và bài tiếp theo, hiện đè phía trên hình với mọi nguồn.
function sendInfo() {
  const brief = (i) => i && { title: i.title, by: both(i) };
  toStage({ name: 'info', now: brief(state.now), next: brief(queue.next()), waiting: queue.list().length });
}
function phoneSnapshot() {
  return {
    now: state.now && { title: state.now.title, who: chose(state.now), full: state.now.full }, guest: !!settings.guest, lists: state.lists, secure: state.phone.secure, folder: state.folder.count, look: state.look, lang: getLang(), rate: state.rate, playing: ['playing', 'buffering'].includes(status.state),
    opening: !!state.download, waiting: held?.kind || '', time: Math.floor(status.time), duration: Math.floor(status.duration), key: state.key, volume: state.volume, queue: queueView(),
    duel: state.duel && { names: state.duel.names, votes: state.duel.votes }, board: state.board.slice(0, 5).map((s) => ({ title: s.title, score: s.score, by: both(s) })), names: [...new Set([...queue.list().flatMap((i) => [i.by, i.by2]), ...[...state.names].reverse()].filter(Boolean))].slice(0, 12), sounds: state.sounds.map(({ name, label }) => ({ name, label })), visual: canDraw(),
  };
}

// ---------- Tách giọng ca sĩ ----------
// Đoán theo tên: bản karaoke, beat, nhạc nền thì không có giọng ca sĩ để tách.
const hasSinger = (song) => !isBacking(`${song.title}`);
const canSplit = (song) => song.type === 'youtube' || !/^https?:/i.test(song.url || '');
function splitView(song) {
  const key = library.keyOf(song);
  return { singer: canSplit(song) && hasSinger(song), split: !splitter ? null : splitter.cached(key) ? 100 : splitter.progress(key), splitFailed: !!song.splitFailed };
}
const fileOf = async (song) => (song.type === 'youtube' ? (await downloader.get(song.id)).file : song.url);
async function splitSong(song, o = {}) {
  const key = library.keyOf(song);
  return splitter.cached(key) || splitter.get(key, await fileOf(song), o);
}
// Hai file đã tách, phát song song với hình.
const splitSound = (s) => ({ beat: server.addMedia(s.music), voice: server.addMedia(s.voice) });
// Nốt để chấm và vẽ thanh nốt. loose: nốt lấy từ bản khác của bài nên cho phép lệch nhịp rộng hơn. whole: đã đủ cả bài, chấm lại từ đầu theo bản thu tạm.
function setNotes(notes, loose = false, whole = false) {
  Object.assign(loaded, { notes, loose, some: null });
  showNotes(notes, loose, whole);
}
function showNotes(notes, loose, whole = false) {
  control.webContents.send('melody', { round: state.round, notes, loose, whole, level: settings.level });
  toStage({ name: 'notes', notes });
}
// Bài có lời mà muốn tắt giọng ca sĩ thì đợi tách xong cả bài rồi mới hát: phát trước thì còn lẫn giọng ca sĩ, không hát được.
const needsSplit = (song) => song.noVoice && canSplit(song) && !splitter.cached(library.keyOf(song));
// Trả về lời báo nếu có gì cần nói với người hát. Tải bài bị lỗi thì ném lỗi cho nơi gọi, tách bị lỗi thì hát với tiếng gốc.
async function splitFirst(song, mine) {
  if (!needsSplit(song)) return '';
  const key = library.keyOf(song), off = () => { song.noVoice = false; if (turn === mine && state.now) state.now.noVoice = false; };
  let from = null, last = {}; // from: lúc phần trăm bắt đầu nhích lên. last: lần nhích gần nhất và đoán lúc đó còn bao nhiêu giây
  const tell = () => {
    if (held !== wish) return;
    const loading = song.type === 'youtube' ? downloader.progress(song.id) : null, percent = loading ?? (splitter.progress(key) || null), label = loading !== null ? tr('Đang tải bài, vui lòng chờ') : tr('Đang tách lời, vui lòng chờ');
    if (loading === null && percent > 0) from ??= { at: Date.now(), percent };
    if (percent !== last.percent) last = { percent, at: Date.now(), left: from && percent - from.percent > 5 ? ((Date.now() - from.at) * (100 - percent)) / (percent - from.percent) / 1000 : 0 };
    const left = last.left && Math.max(5, Math.ceil((last.left - (Date.now() - last.at) / 1000) / 5) * 5);
    toStage({ name: 'hold', label, title: song.title, percent, text: state.setup || [percent !== null && `${percent}%`, left > 0 && (left < 90 ? tr`còn khoảng ${left} giây` : tr`còn khoảng ${Math.round(left / 60)} phút`)].filter(Boolean).join(', ') || (settings.splitWith ? tr('Đang mở bộ tách giọng') : tr('Lần đầu dùng nên phải dò card đồ họa, có thể mất gần một phút')) });
    pushState({ download: { label: state.setup || label, percent: state.setup ? null : percent, kind: 'split' } });
  };
  const work = async () => {
    const file = await fileOf(song); if (turn !== mine || !state.now?.noVoice) return '';
    try { const s = await (splitter.cached(key) || splitter.get(key, file, { first: true })); return s.notes.length ? '' : tr('Không nghe thấy giọng ca sĩ trong bài này.'); } catch (e) {
      if (turn !== mine || !state.now?.noVoice) return ''; // qua bài khác, hoặc vừa bấm hát luôn
      log('tách giọng lỗi', { key, message: e.message }); off();
      return tr`Chưa tách được giọng ca sĩ. ${e.message}`;
    }
  };
  const began = Date.now(), wish = held = { kind: 'split', free: null }, free = new Promise((ok) => { wish.free = () => { off(); ok(''); }; }), job = work(); job.catch(() => {});
  splitter.lead(key);
  if (!loaded) toStage({ name: 'notice', turn, label: tr('Đang tách lời, vui lòng chờ'), title: song.title, text: whose(song) });
  const timer = setInterval(tell, 500); tell();
  try { const text = await Promise.race([job, free]); log('đợi tách lời', { key, seconds: +((Date.now() - began) / 1000).toFixed(1), ok: !!splitter.cached(key) }); return text; } finally { clearInterval(timer); if (held === wish) held = null; }
}
// Đang hát mà bấm tắt giọng ca sĩ: bài dừng lại đợi tách xong rồi hát tiếp, mới vào bài thì hát lại từ đầu.
async function splitNow() {
  const song = state.now, mine = turn, early = status.time < 30;
  if (!song || !loaded || loaded.beat || loaded.type === 'youtube' || held) return;
  const wait = needsSplit(song), message = await splitFirst(song, mine).catch((e) => { song.noVoice = false; if (turn === mine) state.now.noVoice = false; return tr`Chưa tách được giọng ca sĩ. ${e.message}`; });
  if (turn !== mine || !loaded) return;
  const s = state.now.noVoice && splitter.cached(library.keyOf(song));
  if (s) {
    Object.assign(loaded, splitSound(s)); splitter.use(library.keyOf(song));
    toStage({ name: 'split', turn, fresh: wait, item: { beat: loaded.beat, voice: loaded.voice } });
    setNotes(s.notes);
  }
  pushState({ voice: s ? settings.voiceLevel : null, download: null, message });
  if (wait) { if (s && early) ACTIONS.restart(); else toStage({ name: 'release' }); }
}
// Các bài trong hàng chờ được tách sẵn, lần lượt, sau khi đã tải xong.
let splitting = false;
async function splitAhead() {
  if (splitting) return;
  splitting = true;
  try {
    while (state.store.moving === null) {
      const item = queue.list().find((i) => i.noVoice && !i.splitFailed && !splitter.cached(library.keyOf(i)) && (i.type === 'file' || downloader.cached(i.id)));
      if (!item || lowDisk()) break;
      try { await splitSong(item); } catch (e) { if (item.noVoice && !/^(Đã hủy|Cancelled)/.test(e.message)) { item.splitFailed = true; log('tách sẵn lỗi', { message: e.message }); } }
      pushState();
    }
  } finally { splitting = false; }
}

// ---------- Học từ bản khác của cùng một bài ----------
// Bài karaoke không lời: tìm bản có ca sĩ để chấm từng nốt. Thi hát chung một bài: xem câu nào của ai.
const wantsGuide = (song) => settings.scoring && settings.autoGuide && canSplit(song) && !hasSinger(song);
const sharing = () => duel.kind() === 'chung';
function guideText(song) {
  if (!partner) return '';
  const key = library.keyOf(song), busy = partner.text(key, 'loi') || partner.text(key, 'not');
  if (busy) return busy;
  if (!wantsGuide(song)) return '';
  const r = partner.cached(key, 'not');
  return !r ? '' : r.found ? tr`Chấm từng nốt theo bản "${r.from.title.slice(0, 60)}"` : tr('Không tìm được bản có ca sĩ nên chấm theo hợp âm');
}
// Bài đang hát còn đang tải thì việc làm sẵn không giành đường truyền với nó.
async function fileLater(song) {
  const now = state.now;
  if (now?.type === 'youtube' && now.id !== song.id && downloader.progress(now.id) !== null) await downloader.get(now.id).catch(() => {});
  return fileOf(song);
}
const missed = new Map(); // việc vừa hỏng vì mạng: lát nữa mới làm sẵn lại
async function learn(kind, song, first, onPart) {
  const key = library.keyOf(song);
  try { return await partner.get(kind, key, song, () => (first ? fileOf(song) : fileLater(song)), { first, onPart }); } catch (e) { if (!/hủy|cancelled/i.test(e.message)) { missed.set(`${kind}.${key}`, Date.now()); log('chưa học được từ bản khác', { kind, key, message: e.message }); } return null; }
}
async function guideNow() {
  const song = state.now, mine = turn;
  if (!song || !loaded || loaded.type === 'youtube' || loaded.notes || !wantsGuide(song)) return;
  const still = () => turn === mine && loaded && !loaded.notes;
  // Nốt quanh chỗ đang hát có trước, cả bài có sau. Chấm điểm tính lại từ đầu nên không mất đoạn đã hát.
  const r = await learn('not', song, true, (some) => { if (still()) { loaded.some = some; showNotes(some, true); } });
  const [round, old] = [...late].find(([, x]) => x.turn === mine) || [];
  if (r?.found && still()) { setNotes(r.notes, true, owed === mine); pushState(); } // đang nợ thì đợi điểm chấm lại rồi mới coi là xong
  else if (r?.found && old) control.webContents.send('melody', { round, notes: r.notes, loose: true, whole: true, level: old.level });
  else { if (old) late.delete(round); settle(mine); }
}
// Bản đối chứng của lượt này đã xong, hoặc không có: thôi thu tạm. Bài đang đợi hiện điểm thì hiện luôn.
function settle(mine) { if (owed !== mine) return; owed = 0; if (held?.kind === 'score') held.free(); else pushState(); }
async function planNow() {
  const song = state.now, mine = turn;
  if (!song || !loaded || loaded.type === 'youtube' || !canSplit(song) || !sharing()) return;
  const r = await learn('loi', song, true);
  if (r && turn === mine) duel.lines(r, loaded?.notes);
}
// Bài vừa vào hàng chờ là tìm bản đối chứng ngay, cùng lúc với tải video. partner tự xếp thứ tự và làm mỗi lúc vài bài.
function learnAhead() {
  if (state.store.moving !== null || lowDisk()) return;
  for (const song of queue.list()) {
    if (!canSplit(song)) continue;
    const key = library.keyOf(song);
    for (const kind of [...(sharing() ? ['loi'] : []), ...(wantsGuide(song) ? ['not'] : [])]) if (!partner.cached(key, kind) && Date.now() - (missed.get(`${kind}.${key}`) || 0) > 10 * 60 * 1000) learn(kind, song, false).then(() => pushState());
  }
}
// Bài đang hát hoặc đang chờ mà có chọn tắt giọng thì còn cần bản đã tách.
const wantsSplit = (key) => [state.now, ...queue.list()].some((i) => i?.noVoice && library.keyOf(i) === key);
function dropSplit(song) { const key = library.keyOf(song); if (!wantsSplit(key)) splitter.cancel(key); }
// Bỏ việc của các bài không còn trong hàng chờ.
const forget = () => partner.keepOnly(new Set([...[state.now, ...queue.list()].filter(Boolean).map((i) => library.keyOf(i)), ...[...late.values()].map((x) => x.key)]));
const lowDisk = () => { const disk = fs.statfsSync(state.store.path || app.getPath('userData')); return disk.bavail * disk.bsize < MIN_FREE; };

// ---------- Màn hình ----------
function readDisplays() {
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d) => ({
    id: d.id, primary: d.id === primary, internal: d.internal, label: d.label || '', width: d.size.width, height: d.size.height, scale: d.scaleFactor, hz: Math.round(d.displayFrequency || 0),
  }));
}
function displayState() {
  const displays = readDisplays(), target = pickStage(displays, settings.stageKey);
  return { displays, stageTarget: target && target.id };
}

// Đang chiếu mà Windows đổi độ phân giải, tỉ lệ phóng hay tần số quét của TV: đặt lại cửa sổ chiếu cho kín màn hình.
let settling = null;
function screenChanged() { clearTimeout(settling); settling = setTimeout(fitScreen, 700); }
function fitScreen() {
  pushState(displayState());
  const d = state.mode === 'extend' && state.stageDisplay !== null && screen.getAllDisplays().find((x) => x.id === state.stageDisplay);
  if (!d || !stageWin || stageWin.isDestroyed()) return;
  const same = () => { const a = stageWin.getBounds(); return ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - d.bounds[k]) <= 1); }, was = stageWin.getBounds();
  if (!same()) { stageWin.setFullScreen(false); stageWin.setBounds(d.bounds); stageWin.setBounds(d.bounds); stageWin.setFullScreen(true); }
  clearStageDisplay(readDisplays(), { id: d.id });
  placeStage();
  strain.begin(screenMode());
  log('màn hình đổi chế độ', { size: d.size, scale: d.scaleFactor, hz: d.displayFrequency, was, now: stageWin.getBounds(), fits: same() });
}

// Màn hình đang chiếu chạy ở chế độ nào, để nhớ chế độ nào từng làm máy này đuối sức.
function screenMode() {
  const d = state.mode === 'extend' && state.stageDisplay !== null && screen.getAllDisplays().find((x) => x.id === state.stageDisplay);
  return d ? `${Math.round(d.size.width * d.scaleFactor)}x${Math.round(d.size.height * d.scaleFactor)}@${Math.round(d.displayFrequency)}` : '';
}

// Khác 0: khung xem lại ở bảng điều khiển tự phát file của bài thay vì chép hình từ màn chiếu. Số này đổi khi mở file khác.
let opened = 0;
const lightNow = () => (strain.easy() && loaded?.type === 'file' ? opened : 0);

// Cửa sổ điều khiển nằm trên màn hình sắp chiếu thì chuyển sang màn hình còn lại.
function clearStageDisplay(displays, target) {
  if (screen.getDisplayMatching(win.getBounds()).id !== target.id) return;
  const other = pickControl(displays, target.id);
  const area = other && screen.getAllDisplays().find((d) => d.id === other.id).workArea;
  if (!area) return;
  if (win.isMinimized()) win.restore(); // cửa sổ đang thu nhỏ thì lệnh dời không có tác dụng
  home ??= { bounds: win.getNormalBounds(), maximized: win.isMaximized() };
  if (win.isMaximized()) win.unmaximize();
  const width = Math.min(home.bounds.width, area.width), height = Math.min(home.bounds.height, area.height);
  const b = { x: Math.round(area.x + (area.width - width) / 2), y: Math.round(area.y + (area.height - height) / 2), width, height };
  win.setBounds(b);
  win.setBounds(b); // hai màn hình khác tỉ lệ phóng: lần đầu Windows có thể đổi cỡ cửa sổ
  if (home.maximized) win.maximize();
}
function returnHome() {
  if (!home) return;
  const { bounds, maximized } = home;
  home = null;
  // Màn hình cũ đã rút ra thì để cửa sổ ở yên chỗ hiện tại.
  const { x, y, width, height } = screen.getDisplayMatching(bounds).bounds;
  const cx = bounds.x + bounds.width / 2, cy = bounds.y + bounds.height / 2;
  if (cx < x || cy < y || cx > x + width || cy > y + height) return;
  if (win.isMaximized()) win.unmaximize();
  win.setBounds(bounds);
  win.setBounds(bounds);
  if (maximized) win.maximize();
}

// Windows dùng tên và logo này ở thanh tác vụ, kể cả khi người dùng ghim phần mềm vào đó.
function nameWindow(w) {
  if (process.platform === 'win32') w.setAppDetails({ appId: APP_ID, appIconPath: LOGO, appIconIndex: 0, relaunchCommand: app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${__dirname}"`, relaunchDisplayName: 'KaraPC' });
}
// Lối tắt có logo nằm cạnh Chay-thu.bat. Ghi lại mỗi lần mở nên chuyển thư mục đi chỗ khác vẫn đúng sau một lần chạy file .bat.
function makeShortcut() {
  if (process.platform !== 'win32') return;
  try { shell.writeShortcutLink(path.join(__dirname, 'KaraPC.lnk'), { target: process.execPath, args: `"${__dirname}"`, cwd: __dirname, description: 'KaraPC', icon: LOGO, iconIndex: 0, appUserModelId: APP_ID }); } catch { /* thư mục chỉ đọc, vẫn mở được bằng Chay-thu.bat */ }
}

function makeView() {
  const view = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  view.setBackgroundColor('#0b0d14');
  // Link trong trình phát YouTube mở bằng trình duyệt của máy, không mở trong ứng dụng.
  view.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  view.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(origin)) e.preventDefault(); });
  return view;
}

function placeStage() {
  if (!stage) return;
  if (state.mode === 'single') stage.setBounds(rect);
  else if (stageWin && !stageWin.isDestroyed()) {
    const [width, height] = stageWin.getContentSize();
    stage.setBounds({ x: 0, y: 0, width, height });
  }
}

// Chuyển khối chiếu giữa hai cửa sổ mà không tải lại trang.
async function setMode(mode, reason = 'người dùng') {
  if (mode === state.mode) return;
  const before = { ...status }, loadsBefore = stageLoads, t0 = Date.now();
  if (mode === 'extend') {
    const displays = readDisplays(), target = pickStage(displays, settings.stageKey);
    const external = target && screen.getAllDisplays().find((d) => d.id === target.id);
    if (external) clearStageDisplay(displays, target);
    const b = external ? external.bounds : { x: 80, y: 80, width: 960, height: 540 };
    stageWin = new BaseWindow({ ...b, title: tr('KaraPC màn hình chiếu'), icon: LOGO, backgroundColor: '#000000', autoHideMenuBar: true, frame: !external });
    nameWindow(stageWin);
    stageWin.on('resize', placeStage);
    stageWin.on('close', (e) => { if (state.mode === 'extend') { e.preventDefault(); setMode('single', 'đóng cửa sổ chiếu'); } });
    win.contentView.removeChildView(stage);
    stageWin.contentView.addChildView(stage);
    state.mode = 'extend';
    state.stageDisplay = external ? external.id : null;
    if (external) stageWin.setFullScreen(true);
  } else {
    const old = stageWin;
    state.mode = 'single';
    state.stageDisplay = null;
    if (old && !old.isDestroyed()) old.contentView.removeChildView(stage);
    win.contentView.addChildView(stage);
    stageWin = null;
    if (old && !old.isDestroyed()) old.destroy();
    returnHome();
  }
  placeStage();
  strain.begin(screenMode());
  pushState({ ...displayState(), light: lightNow() });

  // Windows hoặc chương trình sắp xếp cửa sổ có thể kéo bảng điều khiển về chỗ cũ, khi đó nó bị hình chiếu che mất: dời lại.
  let again = 0;
  for (let i = 0; i < 4; i++) {
    await wait(500);
    if (state.mode === 'extend' && state.stageDisplay !== null && screen.getDisplayMatching(win.getBounds()).id === state.stageDisplay) { again++; clearStageDisplay(readDisplays(), { id: state.stageDisplay }); }
  }
  const moved = (Date.now() - t0) / 1000;
  const playedOn = status.time - before.time;
  const test = {
    to: mode, reason, external: state.stageDisplay !== null, wasPlaying: before.state === 'playing',
    reloaded: stageLoads !== loadsBefore, ...(again && { again }), minimized: win.isMinimized(), seconds: +moved.toFixed(2), played: +playedOn.toFixed(2),
  };
  // Hình phải nằm đúng màn hình đã chọn và không che bảng điều khiển.
  const panel = screen.getDisplayMatching(win.getBounds());
  test.panelOn = panel.label || 'không tên';
  if (state.stageDisplay !== null && stageWin && !stageWin.isDestroyed()) {
    const on = screen.getDisplayMatching(stageWin.getBounds());
    Object.assign(test, { stageOn: on.label || 'không tên', placed: on.id === state.stageDisplay && panel.id !== on.id });
  }
  test.ok = test.placed !== false && !test.reloaded && (!test.wasPlaying || (status.state === 'playing' && playedOn > moved * 0.6));
  log('chuyển màn hình', test);
  if (test.wasPlaying) { results.tests.switchScreen = { ...test, source: loaded && loaded.type }; save(); }
}

// ---------- Phát bài ----------
// again: bài đang hát dở được mở lại bằng nguồn khác, vẫn là một lượt hát.
function load(item, song, extra = {}, again = false) {
  const split = canSplit(song) && song.noVoice && item.type === 'file' && !item.beat && splitter.cached(library.keyOf(song));
  if (split) Object.assign(item, splitSound(split), { notes: split.notes });
  loaded = item; opened++;
  strain.begin(screenMode());
  splitter.use(item.beat ? library.keyOf(song) : null);
  splitter.lead(library.keyOf(song));
  status = { state: 'loading', time: 0, duration: 0 };
  // Bài đã tải hoặc đang tải dần đổi được tông, trình phát chính thức của YouTube thì không.
  const now = { ...song, full: item.type === 'file' };
  log('mở bài', { type: item.type, id: item.id || item.videoId, dangTai: !!item.live });
  toStage({ name: 'load', turn, item });
  toStage({ name: 'volume', value: state.volume });
  toStage({ name: 'trim', value: trimOf(song), now: true });
  toStage({ name: 'voice', level: settings.voiceLevel });
  if (again && state.rate !== 100) toStage({ name: 'rate', value: state.rate });
  now.noVoice = !!(song.noVoice || item.voice);
  owed = item.type === 'file' && !item.notes && wantsGuide(song) && !partner.cached(library.keyOf(song), 'not') ? turn : 0;
  const patch = { now, light: lightNow(), key: 0, ...(!again && { rate: 100 }), voice: item.voice ? settings.voiceLevel : null, download: null, message: '', ...extra };
  if (again) pushState(patch); else { turnSession(); library.sung(song); if (louds.has(library.keyOf(song))) library.setLoudness(song, louds.get(library.keyOf(song))); if (item.type === 'file') shelf.touch(library.keyOf(song)); newRound({ ...patch, videos: shelf.summary() }); }
  sendInfo();
  hearMusic(song);
  if (item.type === 'file' && !item.voice && canSplit(song) && hasSinger(song)) splitter.warm();
  guideNow();
  planNow();
}
// Mỗi lần bắt đầu hát là một lượt chấm điểm mới.
function newRound(patch = {}) {
  live = null;
  toStage({ name: 'live', score: null });
  duel.begin();
  pushState({ round: state.round + 1, ...patch });
}

// ---------- Chấm điểm ----------
const heard = new Map(); // kết quả nghe nhạc của các bài gần đây, kể cả lượt đang nghe dở
// Nghe trước phần nhạc để biết nốt nào hợp. Bài đang tải dở thì đợi tải xong rồi mới nghe.
async function songSound(song) {
  if (song.type === 'youtube') { if (downloader.progress(song.id) !== null) await downloader.get(song.id); if (!downloader.cached(song.id)) return null; }
  else if (/^https?:/i.test(song.url)) return null;
  const pcm = await tools.pcm(song.type === 'file' ? song.url : downloader.cached(song.id).file, RATE);
  keepLoudness(song, pcm);
  return pcm;
}
// Giữ các bài to bằng nhau: đo độ to rồi hạ bài to xuống. Bài chưa đo được thì tạm coi là to bằng phần lớn video trên YouTube.
const louds = new Map(), USUAL = -14;
const loudOf = (song) => louds.get(library.keyOf(song)) ?? library.loudness(song);
const trimOf = (song) => (settings.even ? gainFor(loudOf(song) ?? USUAL) : 1);
function keepLoudness(song, pcm) {
  const key = library.keyOf(song); if (loudOf(song) !== null) return;
  const loud = measure(pcm, RATE); if (loud === null) return;
  louds.set(key, loud); if (louds.size > 500) louds.delete(louds.keys().next().value);
  library.setLoudness(song, loud);
  if (state.now && loaded && library.keyOf(state.now) === key) toStage({ name: 'trim', value: trimOf(song) });
}
async function analyzeSong(song, key) {
  const pcm = await songSound(song); if (!pcm) return null;
  const t = Date.now(), harmony = await analyze(pcm);
  log('nghe nhạc xong', { key, giong: harmony.key, lech: harmony.tuning, seconds: +((Date.now() - t) / 1000).toFixed(1) });
  return harmony;
}
async function hearMusic(song) {
  const key = library.keyOf(song);
  control.webContents.send('melody', { round: state.round, notes: loaded?.notes || loaded?.some || [], loose: !!(loaded?.loose || loaded?.some), whole: !!loaded?.notes && owed === turn, level: settings.level });
  if (!settings.scoring) { if (settings.even && loudOf(song) === null) await songSound(song).catch((e) => log('chưa đo được độ to', { key, message: e.message })); return; }
  try {
    if (!heard.has(key)) {
      heard.set(key, analyzeSong(song, key));
      if (heard.size > 30) heard.delete(heard.keys().next().value);
    }
    const harmony = await heard.get(key);
    if (!harmony) heard.delete(key);
    else if (state.now && library.keyOf(state.now) === key) control.webContents.send('harmony', { round: state.round, harmony });
  } catch (e) { heard.delete(key); log('không nghe được nhạc', { key, message: e.message }); }
}
function onScore(s) {
  if (s?.whole && late.has(s.round)) return rescore(s);
  if (s?.round !== state.round || !state.now || !settings.scoring) return;
  const parts = Object.fromEntries(['note', 'tune', 'steady', 'full', 'hold', 'feel'].map((k) => [k, s.parts?.[k] == null ? null : clamp(s.parts[k], 0, 1)]));
  const sides = duel.singing() && duel.kind() === 'chung' && Array.isArray(s.sides) ? [0, 1].map((i) => (s.sides[i]?.enough ? Math.round(clamp(s.sides[i].score, 0, 100)) : null)) : null;
  if (sides && settings.liveScore) toStage({ name: 'duel-live', scores: sides });
  live = { sides, score: Math.round(clamp(s.score, 0, 100)), parts, comment: String(s.comment || '').slice(0, 200), enough: !!s.enough, leak: !!s.leak, sung: Math.round(clamp(s.sung, 0, 1e5)), ...(s.total > 0 && { right: Math.round(clamp(s.right, 0, 1e4)), notes: Math.round(clamp(s.total, 0, 1e4)) }) };
  toStage({ name: 'live', score: settings.liveScore && live.enough && !live.leak && !sides ? live.score : null });
  if (s.whole) settle(turn);
}
// Bản đối chứng về sau khi đã hiện điểm: sửa lại điểm trong bảng xếp hạng.
function rescore(s) {
  const x = late.get(s.round), score = Math.round(clamp(s.score, 0, 100)); late.delete(s.round);
  log('chấm lại', { was: x.score, score, right: s.right, notes: s.total });
  if (!s.enough || s.leak || !(s.total > 0) || score === x.score || !library.rescore(x.n, score)) return pushState();
  if (x.recording) recordings.score(score, x.recording);
  pushBoard(); pushState({ message: tr`Đã chấm lại bài "${x.title}" theo bản có ca sĩ: ${score} điểm.` });
}
// Chốt điểm của bài vừa hát. Hát quá ít, hoặc micro nghe cả nhạc, thì không có điểm.
function finishScore() {
  const r = live, song = state.now;
  live = null;
  if (!settings.scoring || !song || !r?.enough || r.leak) return null;
  const counts = duel.singing(); // bài hát dở từ trước lúc bắt đầu thi thì không tính
  if (counts) {
    const names = duel.names();
    if (r.sides) {
      for (const i of [0, 1]) if (r.sides[i] !== null) library.addScore({ title: song.title, by: names[i], score: r.sides[i], level: settings.level, take: recordings.active() }, settings.sessionAt);
      duel.add(r.sides.map((p) => p ?? 0));
      pushBoard();
      return { final: duel.finish() };
    }
    Object.assign(song, { by: names[duel.side()], by2: '' });
  }
  const place = library.addScore({ title: song.title, by: song.by, by2: song.by2, score: r.score, level: settings.level, take: recordings.active() }, settings.sessionAt);
  results.tests.score = { ...r, ...place };
  log('điểm', { ...r, ...place, level: settings.level });
  pushBoard();
  recordings.score(r.score);
  if (owed === turn && !counts) { late.set(state.round, { turn, key: library.keyOf(song), n: place.n, title: song.title, score: r.score, level: settings.level, recording: recordings.active() }); if (late.size > 3) late.delete(late.keys().next().value); }
  if (counts) duel.add([r.score]);
  return { ...r, ...place, title: song.title, by: both(song), celebrate: settings.autoFx, final: duel.done() ? duel.finish() : null };
}
const pushBoard = () => pushState({ board: library.board(settings.sessionAt), names: library.names(), scored: library.countScores() });
// Nghỉ hát quá lâu thì bảng "Buổi này" bắt đầu lại từ đầu. Điểm cũ vẫn còn trong hai bảng kia.
function turnSession() {
  const at = library.sessionStart(settings.sessionAt, REST);
  if (at === settings.sessionAt) return;
  log('sang buổi mới', { from: new Date(at).toISOString() }); saveSettings({ sessionAt: at }); pushBoard();
}

function stopCurrent() {
  if (held?.kind === 'score') finishScore(); // đang đợi chấm mà vào bài khác: ghi điểm tính tới lúc này
  held = null; owed = 0; state.download = null;
  clearTimeout(nextTimer);
  startNow = null;
  scoreUntil = 0;
  turn++;
  duel.leave();
  const old = state.now;
  state.now = null;
  loaded = null; state.light = 0;
  splitter.use(null);
  splitter.lead(null);
  status = { state: 'idle', time: 0, duration: 0 };
  control.webContents.send('status', status);
  if (old) { dropSplit(old); dropConvert(old); }
  if (old?.type === 'youtube') {
    if (downloader.progress(old.id) !== null && !queue.list().some((i) => i.id === old.id)) downloader.cancel(old.id);
    downloader.release(old.id);
  }
}

// Hết bài mà bản đối chứng chưa xong thì đợi thêm một lát để chấm đủ cả đoạn đầu. Lâu quá thì hiện điểm tạm, bản đối chứng về sau thì chấm lại.
function endSong() {
  if (held) return;
  if (owed !== turn || !live?.enough || live.leak) return closeSong();
  const wish = held = { kind: 'score', free: () => { clearTimeout(timer); if (held !== wish) return; held = null; closeSong(); } }, timer = setTimeout(() => wish.free(), CHECK);
  toStage({ name: 'hold', label: tr('Đang chấm điểm, vui lòng chờ'), title: state.now.title, text: tr('Đang so từng nốt với bản có ca sĩ') });
  pushState({ download: { label: tr('Đang chấm điểm, vui lòng chờ'), percent: null, kind: 'score' } });
}
// Hiện điểm rồi mới sang bài kế tiếp.
function closeSong() {
  const leak = settings.scoring && live?.leak, result = finishScore();
  const final = result?.final, card = result && result.score !== undefined ? result : null;
  playNext({ result: card, final, pause: (card ? SCORE_CARD : 0) + (final ? FINAL_CARD : 0) || (queue.list().length ? NEXT_CARD : 0) });
  if (leak) pushState({ message: tr('Bài vừa rồi không có điểm vì micro nghe cả nhạc. Hãy để micro xa loa hơn, hoặc đặt cho mixer, soundcard chỉ gửi tiếng micro vào máy tính.') });
}

// Hát bài đầu hàng chờ. pause: hiện thẻ điểm hoặc thẻ "Bài tiếp theo" vài giây trước khi phát.
function playNext({ pause = 0, result = null, final = null } = {}) {
  stopCurrent();
  tidyVideos();
  const song = state.store.moving === null ? queue.take() : null, next = song && { title: song.title, who: chose(song) }, mine = turn;
  // Thẻ điểm của bài hiện trước, rồi tới thẻ kết quả cuộc thi nếu vừa thi xong.
  if (result) toStage({ name: 'score', turn, result, next: final ? null : next });
  const showFinal = () => { if (turn === mine && !loaded) toStage({ name: 'final', turn, final, next, celebrate: settings.autoFx }); };
  if (final) setTimeout(showFinal, result ? SCORE_CARD : 0);
  if (!song) {
    if (result || final) {
      scoreUntil = Date.now() + pause;
      nextTimer = setTimeout(() => toStage({ name: 'idle', turn }), pause + SCORE_ALONE - SCORE_CARD);
    } else toStage({ name: 'idle', turn });
    pushState({ download: null, message: '', key: 0, rate: 100 });
    sendInfo();
    forget();
    return;
  }
  state.now = { ...song, full: false };
  forget();
  if (!result && !final && pause) toStage({ name: 'notice', turn, label: tr('Bài tiếp theo'), title: song.title, text: whose(song) });
  const begin = (early) => { startNow = null; clearTimeout(nextTimer); if (turn === mine) play(song, mine, !!pause && !result && !final && !early); };
  if (song.type === 'youtube') downloader.open(song.id).catch(() => {}); // tận dụng lúc hiện thẻ để mở trước
  if (wantsGuide(song)) learn('not', song, true);
  if (needsSplit(song)) { splitter.lead(library.keyOf(song)); splitSong(song, { first: true }).catch(() => {}); } // tách luôn trong lúc hiện điểm bài trước
  pushState();
  sendInfo();
  if (pause) { startNow = () => begin(true); nextTimer = setTimeout(begin, pause); } else begin();
}
// Đang thi hát thì báo tới lượt ai, bình thường thì báo ai chọn bài.
function whose(song) {
  if (duel.on()) return duel.kind() === 'chung' ? tr`${duel.names().join(tr(' và '))} thi hát` : tr`Tới lượt ${duel.names()[duel.side()]}`;
  return chose(song);
}
// Bài đang chờ sau thẻ điểm mà có bài khác chen vào: trả nó về đầu hàng chờ để không bị mất.
function putBack() {
  if (!startNow) return;
  startNow = null;
  clearTimeout(nextTimer);
  queue.add(state.now, { first: true });
}

const isLocal = (song) => song.type === 'file' && !/^https?:/i.test(song.url || '');
// File trên máy: đọc thẳng nếu được, không thì đổi sang MP4 rồi phát. force: vừa đọc thẳng mà lỗi.
async function playFile(song, mine, force = false) {
  if (!isLocal(song)) return load({ type: 'file', url: server.addMedia(song.url) }, song, {}, force);
  const key = library.keyOf(song);
  try {
    const file = await converter.open(key, song.url, { force, onWait: () => {
      if (turn !== mine) return;
      toStage({ name: 'notice', turn, label: tr('Đang chuyển đổi để phát được'), title: song.title, text: whose(song) });
      pushState({ message: '', download: { label: tr(CHANGING), percent: converter.progress(key) } });
    } });
    const message = turn === mine ? await splitFirst(song, mine) : '';
    if (turn === mine) load({ type: 'file', url: server.addMedia(file) }, song, message ? { message } : {}, force);
  } catch (e) { if (turn === mine) official(song, e.message); }
}
const CHANGING = 'Đang chuyển đổi file để phát được';
function dropConvert(song) { const key = library.keyOf(song); if (isLocal(song) && ![state.now, ...queue.list()].some((i) => i && library.keyOf(i) === key)) converter.cancel(key); }

async function play(song, mine, cardShown) {
  if (song.type === 'file') return playFile(song, mine);
  const started = Date.now(), { id } = song, hit = downloader.cached(id);
  if (!hit) {
    pushState({ message: '', download: { label: tr('Đang mở bài, thường mất vài giây'), percent: null } });
    if (!cardShown) toStage({ name: 'notice', turn, label: tr('Đang mở bài'), title: song.title, text: whose(song) });
  }
  try {
    let r = await downloader.open(id);
    if (turn !== mine) return;
    if (song.title === id || !song.title) song.title = r.title;
    r.finished?.catch(() => {});
    const message = await splitFirst(song, mine);
    if (turn !== mine) return;
    if (downloader.cached(id)) r = await downloader.open(id); // vừa đợi vừa tải xong rồi
    const item = { type: 'file', videoId: id };
    if (r.file) item.url = server.addMedia(r.file);
    else {
      item.live = { duration: r.duration, tracks: {} };
      for (const [k, t] of Object.entries(r.tracks)) item.live.tracks[k] = { url: server.addMedia(t), mime: t.mime, init: t.init, segments: t.segments };
      r.finished.then(() => { log('tải xong', { id, seconds: +((Date.now() - started) / 1000).toFixed(1) }); setTimeout(tidyVideos, 200); })
        .catch((e) => { if (turn === mine && loaded?.live) official(song, tr`Mất kết nối khi đang tải (${e.message}).`, status.time); });
    }
    const test = { ok: true, id, seconds: +((Date.now() - started) / 1000).toFixed(1), kind: r.file ? 'file có sẵn' : 'vừa tải vừa phát' };
    results.tests.open = test;
    log('mở được bài', test);
    load(item, song, message ? { message } : {});
  } catch (e) {
    results.tests.open = { ok: false, id, message: e.message };
    log('tải lỗi', { id, message: e.message });
    if (turn === mine) official(song, e.message);
  }
}
// Không tải được thì vẫn hát bằng trình phát chính thức của YouTube.
function official(song, why, start = 0) {
  if (song.url) { // bài từ trang khác không có trình phát thay thế
    toStage({ name: 'notice', turn, label: tr('Không mở được bài này'), title: song.title, text: '' });
    pushState({ download: null, message: tr`Không mở được bài này. ${why}` });
    const mine = turn;
    nextTimer = setTimeout(() => { if (turn === mine) playNext(); }, 4000);
    return;
  }
  load({ type: 'youtube', id: song.id, start: Math.floor(start) }, song, { message: tr`Đang phát bằng YouTube nên tạm thời không đổi tông được. ${why}` }, start > 5);
}

// ---------- Hàng chờ ----------
function addSong(song, { first = false, now = false } = {}) {
  if (state.store.moving !== null) throw new Error(tr('Đang chuyển các bài sang chỗ lưu mới. Chờ xong rồi chọn tiếp nhé.'));
  if (song.type !== 'file') downloader.know(song);
  if (settings.autoSplit && canSplit(song) && hasSinger(song)) song = { ...song, noVoice: true };
  if (now) putBack();
  const item = queue.add(song, { first: first || now });
  log('thêm bài', { type: item.type, id: item.id, by: both(item) || undefined });
  setImmediate(learnAhead);
  if (now) playNext();
  else if (state.now && status.state !== 'error') fillAhead(); // bài đang mở bị lỗi thì vào bài mới luôn
  else if (scoreUntil > Date.now()) { fillAhead(); clearTimeout(nextTimer); nextTimer = setTimeout(playNext, scoreUntil - Date.now()); } // để mọi người xem xong điểm
  else playNext();
  return item;
}
// Tự tải mọi bài trong hàng chờ, lần lượt từng bài, sau khi bài đang hát tải xong.
let filling = false;
async function fillAhead() {
  if (filling) return;
  filling = true;
  try {
    while (state.store.moving === null) {
      const now = state.now;
      if (now?.type === 'youtube' && downloader.progress(now.id) !== null) { await downloader.get(now.id).catch(() => {}); continue; }
      const item = queue.list().find((i) => !i.failed && (isLocal(i) ? !i.checked : i.type === 'youtube' && !downloader.cached(i.id)));
      if (!item) break;
      if (lowDisk()) { pushState({ message: tr('Ổ đĩa sắp đầy nên tạm ngừng tải sẵn các bài trong hàng chờ.') }); break; }
      if (isLocal(item)) { // đổi trước các file mà trình phát không đọc được
        item.checked = true;
        try { await converter.open(library.keyOf(item), item.url, { onWait: () => pushState() }); } catch (e) { if (queue.list().includes(item)) { item.failed = true; log('chuyển đổi sẵn lỗi', { message: e.message }); } }
        pushState();
        continue;
      }
      const t = Date.now();
      try { await downloader.get(item.id); pushState(); log('tải sẵn xong', { id: item.id, seconds: +((Date.now() - t) / 1000).toFixed(1) }); } catch (e) {
        if (queue.list().includes(item) && state.store.moving === null) { item.failed = true; log('tải sẵn lỗi', { id: item.id, message: e.message }); }
      }
      tidyVideos();
    }
  } finally { filling = false; }
  splitAhead(); learnAhead();
}
// Dọn file dở dang, bài quá hạn giữ và bài vượt dung lượng cho phép.
function tidyVideos() {
  downloader.sweep(state.now && state.now.id);
  const gone = shelf.tidy();
  pushState({ videos: shelf.summary() });
  return gone;
}
// Danh sách cho mục Đã tải, Đã hát và Yêu thích. all: kể cả bài chỉ còn phần đã tách giọng, dùng khi quản lý.
function songList(kind, text = '', all = false) {
  const starred = (songs) => songs.map((s) => ({ ...s, favorite: !!library.get(s.key)?.favorite }));
  if (kind === 'folder') return starred(folder.list(text));
  if (String(kind).startsWith('list:')) return library.songsIn(kind.slice(5), text);
  if (kind !== 'saved') return library.list(kind, text);
  return shelf.list().filter((v) => (all || v.video) && matches(v, text)).map((v) => ({
    file: v.key, key: library.get(v.key) ? v.key : null, type: v.video ? 'youtube' : 'file', id: v.id, title: v.title, channel: v.channel, duration: v.duration,
    favorite: !!library.get(v.key)?.favorite, video: v.video, split: v.split, bytes: v.bytes, at: v.at, used: v.used, ref: !!v.ref, sung: !!v.sung, until: v.until, busy: v.busy, singing: !!state.now && library.keyOf(state.now) === v.key,
  }));
}
// Gợi ý bài tiếp theo, dựa trên các bài YouTube vừa hát. Bỏ bài đang chờ và bài mới hát gần đây.
async function adviceList(most = 12) {
  const sung = library.list('sung', '', 40), now = [state.now, ...queue.list()].filter(Boolean), old = new Set([...now, ...sung].map((s) => s.id).filter(Boolean));
  const seeds = [...new Map([...now.slice(0, 1), ...sung].filter((s) => s.type === 'youtube' && s.id).map((s) => [s.id, s])).values()].slice(0, 4);
  if (!seeds.length) return [];
  const singer = (s) => String(s.title).split(/\s*[|\-–—]\s*/).find((p) => isSinger(p.trim())) || '';
  return (await advise(seeds, { most, skip: (s) => old.has(s.id), singer })).map((s) => ({ ...s, favorite: library.isFavorite({ type: 'youtube', id: s.id }) }));
}
// Mọi danh sách, dùng chung cho bảng điều khiển và điện thoại.
async function openList(kind, text, { all = false, fresh = false } = {}) {
  if (kind === 'advice') return adviceList();
  if (kind === 'folder' && settings.folder && (fresh || !folder.view().path)) await folder.open(settings.folder);
  return songList(kind, text, all);
}
// Dán link: lấy tên bài qua oEmbed, không cần chờ tải.
async function titleOf(id) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`, { signal: AbortSignal.timeout(4000) });
    const j = await r.json();
    return { title: j.title, channel: j.author_name };
  } catch { return { title: id }; }
}

// Tìm theo tên, hoặc theo link YouTube chia sẻ từ điện thoại. Kèm dấu yêu thích.
async function findSongs(text, kind = settings.findKind, page = 0) {
  const item = /[./]/.test(text) ? parseLink(text) : null;
  const r = item?.type === 'youtube' ? { songs: [{ id: item.id, duration: 0, channel: '', ...await titleOf(item.id) }] } : await search.page(text, kind, page);
  return { ...r, songs: r.songs.map((s) => ({ ...s, favorite: library.isFavorite({ type: 'youtube', id: s.id }) })) };
}

// ---------- Lệnh chung cho bảng điều khiển và điện thoại ----------
function checked(song) {
  if (!song || !/^[A-Za-z0-9_-]{11}$/.test(song.id || '')) throw new Error(tr('Bài hát không hợp lệ.'));
  return { type: 'youtube', id: song.id, url: downloader.page(song.id), title: song.title || song.id, channel: song.channel, duration: song.duration };
}
// Bài mà nút bấm đang nói tới: có mã thì lấy trong danh sách của máy, không thì là kết quả tìm.
function chosen({ key, song }) {
  const saved = key && (library.get(String(key)) || folder.get(String(key)));
  if (key && !saved) throw new Error(tr('Không còn bài này trong danh sách.'));
  return saved || checked(song);
}
const gone = (song) => isLocal(song) && !fs.existsSync(song.url);
const showLists = () => pushState({ lists: library.lists() });
let lastSay = 0, emojiCount = 0;
setInterval(() => { emojiCount = 0; }, 1000);
const ACTIONS = {
  // key: bài lấy từ danh sách đã hát hoặc yêu thích. song: bài lấy từ kết quả tìm.
  add({ by, by2, first, now, ...pick }, from) {
    const song = chosen(pick);
    if (gone(song)) throw new Error(tr('File của bài này không còn trên máy.'));
    const item = addSong({ ...song, by, by2, phone: from?.phone || null }, { first: !!first && from?.host !== false, now: !!now && !from });
    return { qid: item.qid };
  },
  favorite({ on, ...pick }) { library.favorite(chosen(pick), on); pushState(); },
  // Danh sách riêng. from: 'queue' là lấy bài đang hát và các bài đã chọn.
  'list-make': ({ label, from, ...pick }) => { const id = library.makeList(label, from === 'queue' ? [state.now, ...queue.list()].filter(Boolean) : pick.key || pick.song ? [chosen(pick)] : []); showLists(); return { id }; },
  'list-name'({ id, label }) { library.renameList(id, label); showLists(); },
  'list-drop'({ id }) { library.dropList(id); showLists(); },
  'list-put'({ id, on, ...pick }) { library.putIn(id, chosen(pick), on); showLists(); },
  'list-sing'({ id, by, by2 }, from) {
    const songs = library.songsIn(String(id)).map((s) => library.get(s.key)).filter((s) => !gone(s)), room = 100 - queue.list().length;
    if (!songs.length) throw new Error(tr('Danh sách này chưa có bài nào hát được.'));
    for (const s of songs.slice(0, room)) addSong({ ...s, by, by2, phone: from?.phone || null });
    return { count: Math.min(room, songs.length) };
  },
  remove({ qid }, from) {
    const old = queue.list().find((i) => i.qid === +qid);
    if (from?.host === false && old && old.phone !== from.phone) throw new Error(tr('Bạn chỉ bỏ được bài do bạn chọn.'));
    const item = queue.remove(+qid);
    if (item) { dropConvert(item); forget(); }
    if (item?.type === 'youtube' && state.now?.id !== item.id && !queue.list().some((i) => i.id === item.id)) downloader.cancel(item.id);
  },
  // Ghi ai hát một bài, một hoặc hai người. Sửa được lúc bài đang chờ và cả lúc đang hát, để điểm và bản thu mang đúng tên.
  singers({ qid, by, by2 }, from) {
    const now = state.now?.qid === +qid ? state.now : null, item = now || queue.list().find((i) => i.qid === +qid);
    if (!item) throw new Error(tr('Bài này không còn trong danh sách.'));
    if (from?.host === false && item.phone !== from.phone) throw new Error(tr('Bạn chỉ sửa được bài do bạn chọn.'));
    if (now) Object.assign(now, pair(by, by2));
    if (now && !duel.singing() && recordings.active()) recordings.name(recordings.active(), now.by, now.by2); // đang thi thì bản thu mang tên hai bên
    queue.sing(+qid, by, by2);
  },
  move: ({ qid, step }) => { queue.move(+qid, +step); },
  place: ({ qid, to }) => { queue.place(+qid, Math.round(+to)); },
  first: ({ qid }) => { queue.toFront(+qid); },
  play({ qid }) { if (!queue.list().some((i) => i.qid === +qid)) return; putBack(); queue.toFront(+qid); playNext(); },
  // Đang hiện điểm mà bấm chuyển thì vào bài kế tiếp luôn. Bài đã hát quá 70% thì vẫn có điểm.
  skip() {
    if (held?.kind === 'score') return held.free();
    if (startNow) return startNow();
    if (state.now && status.duration && status.time / status.duration > 0.7) endSong(); else playNext();
  },
  toggle() { if (!held) toStage({ name: 'toggle' }); },
  restart() { if (held?.kind === 'split') return; if (held) { held = null; state.download = null; } toStage({ name: 'restart' }); if (state.now) { splitter.hint(library.keyOf(state.now), 0); partner.hint(library.keyOf(state.now), 0); newRound(); hearMusic(state.now); planNow(); } },
  seek({ time }) { if (held) return; time = clamp(time, 0, 1e5); toStage({ name: 'seek', time }); if (state.now) { splitter.hint(library.keyOf(state.now), time); partner.hint(library.keyOf(state.now), time); } },
  volume({ value }) { pushState({ volume: Math.round(clamp(value, 0, 100)) }); toStage({ name: 'volume', value: state.volume }); },
  key({ value }) { if (!state.now?.full) return; pushState({ key: Math.round(clamp(value, -6, 6)) }); toStage({ name: 'key', value: state.key }); },
  // Tông nam, tông nữ: tính từ tên bài hoặc từ các nốt ca sĩ hát.
  tone({ who }) {
    if (!state.now?.full) return;
    const shift = shiftFor(who === 'nu' ? 'nu' : 'nam', state.now.title, loaded?.notes);
    if (shift === null) throw new Error(tr('Chưa biết bài này đang ở tông nam hay tông nữ. Hãy chỉnh bằng nút trừ và nút cộng.'));
    ACTIONS.key({ value: shift });
    return { key: shift };
  },
  rate({ value }) { if (!state.now?.full) return; pushState({ rate: Math.round(clamp(value, 80, 120) / 5) * 5 }); toStage({ name: 'rate', value: state.rate }); },
  // Giọng ca sĩ của bài đang hát: 1 là để nguyên, 0 là tắt hẳn. Chưa tách thì tách rồi tự chuyển.
  voice({ level }) {
    if (!state.now) return;
    level = clamp(level, 0, 1);
    if (loaded?.voice) { if (level < 1) saveSettings({ voiceLevel: level }); toStage({ name: 'voice', level }); return pushState({ voice: level }); }
    if (held?.kind === 'split') { if (level < 1) { saveSettings({ voiceLevel: level }); toStage({ name: 'voice', level }); } else { held.free(); dropSplit(state.now); } return pushState(); } // đang đợi tách mà thôi không đợi nữa
    if (loaded?.type === 'youtube' || !canSplit(state.now)) throw new Error(tr('Bài này đang phát từ trang khác nên không tách giọng được.'));
    state.now.noVoice = level < 1;
    if (level < 1) { saveSettings({ voiceLevel: level }); toStage({ name: 'voice', level }); splitNow(); } else dropSplit(state.now);
    pushState();
  },
  split({ qid, on }) {
    const item = queue.list().find((i) => i.qid === +qid);
    if (!item || !canSplit(item)) return;
    item.noVoice = !!on; item.splitFailed = false;
    if (on) { saveSettings({ voiceLevel: Math.min(0.3, settings.voiceLevel) }); splitAhead(); } else dropSplit(item);
    pushState();
  },
  vote({ side, who }) { duel.vote(who, side); },
  effect({ effect }) {
    const name = String(effect), own = name.startsWith('tep:') ? sounds.open(name) : null;
    if (!own && !EFFECTS.includes(name)) throw new Error(tr('Không có hiệu ứng này.'));
    toStage({ name: 'effect', effect: own ? 'tep' : name, ...own });
  },
  emoji({ emoji }) { if (EMOJI.includes(emoji) && ++emojiCount <= 12) toStage({ name: 'emoji', emoji }); },
  say({ text, by }) {
    const words = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!words) throw new Error(tr('Bạn chưa viết lời nhắn.'));
    if (Date.now() - lastSay < 1500) throw new Error(tr('Vừa có lời nhắn khác, đợi một chút rồi gửi lại.'));
    lastSay = Date.now();
    toStage({ name: 'say', text: words, by: String(by ?? '').trim().slice(0, 24) });
  },
  // Lời chúc to giữa màn hình, kèm bóng bay.
  greet({ text }) {
    const words = line(60)(text);
    if (!words) throw new Error(tr('Bạn chưa viết lời chúc.'));
    if (!canDraw()) throw new Error(tr('Bài này đang phát bằng YouTube nên chưa hiện được lời chúc.'));
    toStage({ name: 'greet', text: words });
  },
};
const EFFECTS = ['applause', 'cheer', 'whistle', 'drum', 'horn', 'trombone', 'confetti', 'fireworks', 'hearts', 'balloons'];
const EMOJI = ['❤️', '👏', '🔥', '🎉', '😂', '😍', '🌹', '🍻'];
// Khách chỉ chọn bài, bỏ bài của mình và cổ vũ. Chủ phòng thì điều khiển được cả buổi hát.
const GUEST = new Set(['add', 'list-sing', 'remove', 'singers', 'effect', 'emoji', 'say', 'vote']), PHONE = new Set([...GUEST, 'favorite', 'first', 'skip', 'toggle', 'restart', 'volume', 'key', 'tone', 'rate', 'greet']);
// from: null là bảng điều khiển trên máy, còn không thì là { phone, host } của điện thoại gửi lệnh.
function act(cmd, from = null) {
  const name = String(cmd?.name);
  if (!Object.hasOwn(ACTIONS, name) || (from && !PHONE.has(name))) throw new Error(tr('Không có lệnh này.'));
  if (from && !from.host && !GUEST.has(name)) throw new Error(tr('Chỉ chủ phòng làm được việc này. Nhập mã PIN ở mục Điều khiển.'));
  awake.used();
  return ACTIONS[name](cmd, from) ?? {};
}

// ---------- Cài đặt ----------
// Mỗi cài đặt có một cách kiểm tra. Giá trị lạ thì bỏ qua, nên file sao lưu bị sửa tay cũng không làm hỏng phần mềm.
const flag = (v) => !!v, oneOf = (list) => (v) => (list.includes(v) ? v : undefined), line = (n) => (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n), whole = (lo, hi) => (v) => Math.round(clamp(v, lo, hi));
const OPTIONS = {
  scoring: flag, liveScore: flag, autoFx: flag, lane: flag, autoSplit: flag, autoGuide: flag, record: flag, fair: flag, even: flag, guest: flag, autoUpdate: flag, autoExtend: flag,
  level: oneOf(['de', 'vua', 'kho']), findKind: oneOf(KINDS), keepHours: oneOf(KEEPS), roomGB: oneOf(ROOMS), mood: oneOf(['', 'tet', 'noel', 'sinh-nhat']), theme: oneOf(['toi', 'sang', 'may']), lang: oneOf(['vi', 'en']), back: oneOf(Object.keys(BACKS)), light: oneOf(Object.keys(LIGHTS)),
  fxVolume: whole(0, 100), lag: whole(0, 500), ticker: line(200), speaker: line(120), wall: (v) => (/^([\w-]{11})?$/.test(v) ? v : undefined), pin: (v) => (/^(\d{4,8})?$/.test(v) ? v : undefined),
};
const cleanOptions = (o) => Object.fromEntries(Object.entries(OPTIONS).filter(([k]) => Object.hasOwn(o, k)).map(([k, clean]) => [k, clean(o[k])]).filter(([, v]) => v !== undefined));

function sendOptions() {
  const { fxVolume, lane, level, record, wall, ticker, mood, lag, speaker, mix } = settings;
  toStage({ name: 'options', fxVolume, lane, level, ticker, mood, lag, speaker });
  toStage({ name: 'recording', on: !!record });
  showWall(wall);
  dressWindow();
  queue.setFair(settings.fair);
  updater?.follow(settings.autoUpdate && !SELFTEST && (!process.env.KARA_APPDATA || !!UPDATE_FROM));
  pushState({ options: { ...Object.fromEntries(Object.keys(OPTIONS).map((k) => [k, settings[k]])), mix } });
}

// Video nền: phát đoạn đã tải về máy. src null là đang tải, false là không tải được nên phát thẳng từ YouTube.
let wallFile = { id: '', src: null };
function showWall(id) {
  if (backdrop) {
    backdrop.want(id);
    const file = backdrop.file();
    if (wallFile.id !== id || !wallFile.src) wallFile = { id, src: file ? server.addMedia(file) : file };
  } else wallFile = { id, src: false };
  toStage({ name: 'wall', ...wallFile });
}

// Thanh tiêu đề và ba nút của cửa sổ theo màu của giao diện đang chọn.
let dressed = '';
function dressWindow() {
  const look = lookNow(), key = `${look.theme} ${look.nen}`;
  if (dressed === key) return;
  dressed = key; pushState({ look });
  try { win.setTitleBarOverlay({ ...barColors(look), height: BAR }); } catch (e) { log('chưa đổi được màu thanh tiêu đề', { message: e.message }); }
}

// ---------- Chỗ lưu bài đã tải ----------
// Mỗi khi đổi chỗ lưu thì tạo lại các phần làm việc với kho bài.
function openStores(dir, { test = null, onProgress = () => {} } = {}) {
  downloader = createDownloader({ dir, tools, onProgress, onLog: log, resolve: test?.fakeResolve });
  splitter = createSplitter({ dir, tools, getChoice: () => settings.splitWith, setChoice: (splitWith) => saveSettings({ splitWith }), onProgress: () => onProgress({ step: 'split' }), onLog: log });
  splitter.slow(!!strain?.easy());
  const rank = (key) => { const i = [state.now, ...queue.list()].findIndex((x) => x && library.keyOf(x) === key); return i < 0 ? 999 : i; };
  partner = createPartner({ dir, tools, search, splitter, rate: RATE, clock: (key) => (state.now && library.keyOf(state.now) === key ? status.time : 0), rank, onChange: () => pushState(), onLog: log });
  converter = createConverter({ dir, tools, onProgress: () => onProgress({ step: 'convert' }), onLog: log });
  const inUse = () => new Set([state.now, ...queue.list()].filter(Boolean).map(library.keyOf));
  shelf = createShelf({ downloader, splitter, converter, partner, library, limits: () => (SELFTEST ? { keep: 0, room: 0 } : { keep: settings.keepHours, room: settings.roomGB, from: settings.keepFrom }), busy: inUse, onLog: log });
  reopen = (next) => openStores(next, { test, onProgress });
}
let reopen = null, wished = null; // wished: chỗ mới người dùng vừa chọn, đang chờ bấm đồng ý
const homeStore = () => app.getPath('userData');
const showStore = (more = {}) => pushState({ store: { ...state.store, own: state.store.path !== homeStore(), ...more } });
// Ổ chứa bài đang không cắm vào thì dùng tạm chỗ mặc định, không quên chỗ đã chọn.
function findStore() {
  if (!settings.store || SELFTEST) return { path: homeStore(), missing: false };
  if (place.usable(settings.store)) return { path: settings.store, missing: false };
  state.message = tr`Không mở được thư mục lưu bài ${settings.store}. Có thể ổ đĩa chưa cắm. Bài mới được lưu tạm vào ổ hệ thống, cắm lại ổ rồi mở lại KaraPC là dùng tiếp như cũ.`;
  log('không thấy thư mục lưu bài', {});
  return { path: homeStore(), missing: true };
}
async function moveStore(to) {
  const from = state.store.path;
  if (state.now || loaded) throw new Error(tr('Hãy đổi thư mục khi không có bài nào đang phát.'));
  if (state.store.moving !== null) throw new Error(tr('Đang chuyển các bài, chờ xong nhé.'));
  showStore({ moving: 0 });
  try {
    for (const x of [downloader, splitter, converter]) x.stopAll();
    partner.keepOnly(new Set());
    for (let i = 0; ![downloader, splitter, partner, converter].every((x) => !x.idle || x.idle()); i++) { if (i > 100) throw new Error(tr('Còn việc chưa dừng được. Hãy thử lại sau ít giây.')); await wait(200); }
    let last = 0;
    const { clean } = await place.move(from, to, { onProgress: (percent) => { if (percent === last) return; last = percent; showStore({ moving: percent }); } });
    saveSettings({ store: to === homeStore() ? '' : to });
    reopen(to);
    Object.assign(state.store, { path: to, missing: false });
    clean();
    log('đổi chỗ lưu bài', { own: to !== homeStore() });
  } finally { showStore({ moving: null }); }
  tidyVideos(); fillAhead();
}

// ---------- Điện thoại ----------
let hearError = '';
// Đoạn ghi âm từ điện thoại (WebM hoặc MP4). Chưa có bộ nhận giọng nói thì tải, và báo điện thoại đợi.
async function hearPhone(data) {
  if (!data.length) { if (hearing.ready()) hearing.warm().catch(() => {}); return {}; } // vừa bấm micro: mở sẵn mô hình trong lúc người ta nói
  if (hearError) { const message = hearError; hearError = ''; throw new Error(message); }
  if (!hearing.ready()) { hearing.warm().catch((e) => { hearError = e.message; }); return { load: hearing.load() }; }
  await tools.ensure();
  const file = path.join(app.getPath('temp'), `karapc-noi-${crypto.randomUUID()}`);
  try { await fs.promises.writeFile(file, data); return await hearing.hear(await tools.pcm(file, 16000)); } finally { fs.rm(file, { force: true }, () => {}); }
}
// Khóa https cho nút micro trên điện thoại. Máy vào mạng khác thì khóa có thêm địa chỉ mới.
let locked = null, lockBook = null;
function lockPhone(addresses) {
  lockBook ??= openStore(path.join(app.getPath('userData'), 'khoa-dien-thoai.json'));
  const old = locked || lockBook.value, next = certificateFor(old, addresses.map((a) => a.address));
  if (next !== old) lockBook.save(next);
  if (next !== locked && locked) remote.setCertificate(next);
  return (locked = next);
}
async function phoneState() {
  const addresses = (await lanAddresses()).map(({ name, address }) => ({ name, address }));
  const pick = addresses.find((a) => a.address === settings.address) || addresses[0];
  const { port, secure, count } = state.phone;
  if (secure) lockPhone(addresses);
  state.phone = { port, secure, count, addresses, address: pick?.address || '', url: pick && port ? `http://${pick.address}:${port}/#${settings.token}` : '', showQr: !!settings.showQr };
  toStage({ name: 'qr', url: state.phone.url, show: state.phone.showQr });
  pushState();
}

function registerIpc() {
  // Chỉ nhận lệnh từ trang của chính phần mềm, không nhận từ khung YouTube.
  const trusted = (e) => e.senderFrame && e.senderFrame.parent === null && e.senderFrame.url.startsWith(origin);
  const handle = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => {
    if (!trusted(e)) return { error: tr('Không được phép.') };
    try { return (await fn(...a)) ?? {}; } catch (err) { return { error: err.message }; }
  });
  const listen = (ch, fn) => ipcMain.on(ch, (e, ...a) => { if (trusted(e)) fn(...a); });

  // Ô tìm nhận cả tên bài lẫn link.
  handle('suggest', async (text) => ({ list: await suggest(text) }));
  handle('find', async (text, kind, page) => {
    const item = /[./]/.test(text) ? parseLink(text) : { type: 'tên bài' };
    if (item.type === 'youtube') return findSongs(text);
    if (item.type === 'web') { const { url: _url, ...song } = await downloader.look(item.url); return { songs: [song] }; }
    if (item.type === 'file') {
      addSong({ type: 'file', url: item.url, title: decodeURIComponent(item.url.split('/').pop().split('?')[0]) });
      return { songs: [], added: true };
    }
    if (/^https?:\/\//i.test(String(text).trim())) return { error: item.message };
    return findSongs(text, kind, page);
  });
  // Tìm bằng giọng nói. Không gửi kèm tiếng: chuẩn bị sẵn bộ nhận giọng nói, chưa có thì tải.
  handle('hear', async (pcm) => {
    if (pcm === undefined) { await hearing.warm(); return { ready: true }; }
    if (!(pcm instanceof Int16Array) || pcm.length > 16000 * 20) throw new Error(tr('Lệnh không hợp lệ.'));
    return hearing.hear(pcm);
  });
  handle('hear-ready', () => ({ ready: hearing.ready() }));
  handle('library', async ({ kind, text, all, fresh }) => ({ songs: await openList(kind, text, { all, fresh }) }));
  handle('lists-of', (pick) => { const on = library.inLists(chosen(pick)); return { lists: library.lists().map((l) => ({ ...l, on: on.includes(l.id) })) }; });
  handle('top', (kind) => ({ rows: library.top(kind === 'bai' ? 'bai' : 'nguoi') }));
  handle('open-folder', async () => {
    const r = await dialog.showOpenDialog(win, { title: tr('Chọn thư mục nhạc của bạn'), buttonLabel: tr('Mở thư mục'), properties: ['openDirectory'], ...(settings.folder && { defaultPath: settings.folder }) });
    if (r.canceled) return { canceled: true };
    saveSettings({ folder: r.filePaths[0] });
    await folder.open(settings.folder);
    return folder.view();
  });
  handle('backup', async () => {
    const day = new Date(), name = `KaraPC ${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}.karapc`;
    const r = await dialog.showSaveDialog(win, { title: tr('Lưu bản sao'), defaultPath: path.join(app.getPath('documents'), name), filters: backupFile() });
    if (r.canceled) return { canceled: true };
    fs.writeFileSync(r.filePath, backup.pack(settings, library));
    return { file: r.filePath };
  });
  handle('restore', async () => {
    const r = await dialog.showOpenDialog(win, { title: tr('Chọn file sao lưu'), defaultPath: app.getPath('documents'), properties: ['openFile'], filters: backupFile() });
    if (r.canceled) return { canceled: true };
    if (fs.statSync(r.filePaths[0]).size > 50e6) throw new Error(tr('Đây không phải file sao lưu của KaraPC, hoặc file đã hỏng.'));
    return restore(fs.readFileSync(r.filePaths[0], 'utf8'));
  });
  handle('options', (o) => {
    if (o.pin !== undefined && !/^(\d{4,8})?$/.test(String(o.pin).trim())) throw new Error(tr('Mã PIN gồm 4 đến 8 chữ số.'));
    if (o.guest && !(o.pin ?? settings.pin)) throw new Error(tr('Hãy đặt mã PIN trước.'));
    if (o.pin === '') o.guest = false;
    if (o.wall !== undefined) {
      const text = String(o.wall).trim(), item = text && parseLink(text);
      if (text && item?.type !== 'youtube') throw new Error(tr('Hãy dán link của một video YouTube.'));
      o.wall = text ? item.id : '';
    }
    if (o.lang !== undefined && o.lang !== getLang() && state.now) throw new Error(tr('Hãy đổi ngôn ngữ khi không có bài nào đang phát.'));
    const next = cleanOptions(typeof o.pin === 'string' ? { ...o, pin: o.pin.trim() } : o);
    if ((next.keepHours !== undefined || next.roomGB !== undefined) && !o.sure) {
      const lose = shelf.preview({ keep: next.keepHours ?? settings.keepHours, room: next.roomGB ?? settings.roomGB });
      if (lose.count) return { ask: lose }; // mức mới làm mất bài thì hỏi lại đã
    }
    saveSettings(next);
    if (o.pin !== undefined) remote?.setPin(settings.pin);
    if (o.even !== undefined && state.now && loaded) { toStage({ name: 'trim', value: trimOf(state.now) }); if (o.even) hearMusic(state.now); }
    if (o.scoring === false || o.liveScore === false) { toStage({ name: 'live', score: null }); toStage({ name: 'duel-live', scores: [null, null] }); }
    if (o.scoring === false) live = null; else if (o.scoring && state.now) hearMusic(state.now);
    if (o.scoring || o.autoGuide) { guideNow(); learnAhead(); }
    sendOptions();
    if (next.lang) setTimeout(() => speak(next.lang), 0);
    if (o.keepHours !== undefined || o.roomGB !== undefined) return tidyVideos();
  });
  handle('score-name', (n, by, by2) => { const got = library.nameScore(+n, by, by2); if (got) { const [one, ...rest] = got.names; recordings.name(got.take, one, rest.join(tr(' và '))); } pushBoard(); });
  handle('scores-clear', () => { late.clear(); const count = library.clearScores(); pushBoard(); return { count }; });
  // Bấm nhầm thì quay lại được buổi trước: at là lúc bắt đầu của buổi đó.
  handle('session-new', (at) => { const was = settings.sessionAt; saveSettings({ sessionAt: Number.isFinite(at) ? clamp(at, 0, Date.now()) : Date.now() }); pushBoard(); return { was }; });
  handle('score-remove', (n) => { library.removeScore(+n); pushBoard(); });
  handle('duel', (o) => { if (o?.stop) duel.stop(); else if (o?.swap) duel.swap(); else { if (!settings.scoring) throw new Error(tr('Bật chấm điểm trong thẻ Điểm rồi mới thi được.')); duel.start(o || {}); learnAhead(); } });
  handle('record-begin', ({ round, rate }) => {
    if (!settings.record || !state.now || round !== state.round) throw new Error(tr('Không thu bài này.'));
    if (lowDisk()) throw new Error(tr('Ổ đĩa sắp đầy nên không thu âm được.'));
    const [by, by2] = !duel.on() ? [state.now.by, state.now.by2] : duel.kind() === 'chung' ? duel.names() : [duel.names()[duel.side()]];
    return { id: recordings.begin({ title: state.now.title, by, by2, rate }) };
  });
  listen('record-chunk', (id, data) => recordings.chunk(id, data));
  listen('record-end', (id) => recordings.end(id));
  handle('record-open', (id) => { const r = recordings.open(id); if (!r) throw new Error(tr('Không còn bản thu này.')); return { url: server.addMedia(r.file), gain: r.gain }; });
  handle('record-save', async (id, set) => {
    const mix = { voice: clamp(set?.voice, 0, 3), music: clamp(set?.music, 0, 2), lag: clamp(set?.lag, -1, 1) }, { name, code } = await recordings.mix(id, mix);
    saveSettings({ mix });
    return { name, link: state.phone.address && state.phone.port ? `http://${state.phone.address}:${state.phone.port}/thu/${code}` : '' };
  });
  handle('record-name', (id, by, by2) => { recordings.name(String(id), by, by2); library.nameTake(String(id), by, by2); pushBoard(); });
  handle('record-remove', (id) => recordings.remove(id));
  handle('record-folder', () => { fs.mkdirSync(recordings.folder, { recursive: true }); return shell.openPath(recordings.folder).then(() => {}); });
  handle('sound-folder', () => shell.openPath(sounds.folder).then(() => {}));
  handle('open-file', async () => {
    const r = await dialog.showOpenDialog(win, { title: tr('Chọn video karaoke'), properties: ['openFile', 'multiSelections'],
      filters: [{ name: tr('Video và nhạc'), extensions: [...VIDEO, ...AUDIO] }, { name: tr('Mọi file'), extensions: ['*'] }] });
    for (const f of r.canceled ? [] : r.filePaths) addSong({ type: 'file', url: f, title: path.basename(f, path.extname(f)) });
  });
  handle('store-pick', async () => {
    const r = await dialog.showOpenDialog(win, { title: tr('Chọn thư mục lưu bài đã tải'), buttonLabel: tr('Chọn thư mục này'), properties: ['openDirectory', 'createDirectory'], defaultPath: state.store.path });
    return r.canceled ? { canceled: true } : askMove(place.inside(r.filePaths[0]));
  });
  handle('store-home', () => { if (state.store.missing) { saveSettings({ store: '' }); showStore({ missing: false }); return { same: true }; } return askMove(homeStore()); }); // ổ cũ không còn: bỏ luôn, dùng chỗ mặc định
  handle('store-move', () => { if (!wished) throw new Error(tr('Hãy chọn thư mục trước.')); const to = wished; wished = null; return moveStore(to).then(() => {}); });
  handle('store-open', () => shell.openPath(state.store.path).then(() => {}));
  handle('open-page', (name) => { const url = Object.hasOwn(PAGES, String(name)) && PAGES[name]; if (!/^https:\/\//.test(url || '')) throw new Error(tr('Không có trang này.')); return shell.openExternal(url); });
  handle('licenses', () => shell.openPath(path.join(__dirname, 'LICENSES.txt')).then((bad) => { if (bad) throw new Error(tr('Không mở được file giấy phép.')); }));
  handle('latest', () => updater.check(true).then(({ version, newer }) => ({ version, newer })));
  handle('update-now', () => {
    if (status.state === 'playing') throw new Error(tr('Đang hát. Hãy bấm lại khi hát xong bài này.'));
    if (!updater.pending()) throw new Error(tr('Bản mới chưa tải xong.'));
    comeBack = true; setTimeout(() => win.close(), 50);
  });
  handle('copy-details', () => { clipboard.writeText([`KaraPC ${about.version}`, `Windows ${process.getSystemVersion()}`, `Electron ${process.versions.electron}`, tr`CPU ${os.cpus()[0]?.model.trim()}, ${os.cpus().length} luồng, RAM ${Math.round(os.totalmem() / 2 ** 30)} GB`, tr`Card đang vẽ: ${results.card || tr('chưa rõ')}`, tr`Tách giọng bằng ${settings.splitWith || tr('chưa dùng')}`].join('\n')); });
  handle('act', (cmd) => act(cmd));
  // Cho bảng điều khiển xem lại hình đang chiếu. Mã này chỉ bảng điều khiển dùng được và hết hạn sau 10 giây.
  // Trình duyệt chỉ cho xin nghe lại nhạc ngay sau một lần bấm, mà bản thu thì tự bắt đầu theo bài.
  handle('record-source', () => control.webContents.executeJavaScript('0', true).then(() => {}));
  // light: chỉ cần file của bài đang hát.
  handle('mirror-source', (light) => (light ? { item: loaded?.type === 'file' ? { url: loaded.url, live: loaded.live } : null } : { id: stage.webContents.getMediaSourceId(control.webContents) }));
  handle('play-direct', () => { if (state.now?.type === 'youtube' && !state.now.url && state.download && !held) { const song = state.now; turn++; official(song, ''); } });
  handle('remove-videos', async (keys) => {
    const want = [].concat(keys).map(String), using = [state.now, ...queue.list()].filter(Boolean).map(library.keyOf);
    partner.keepOnly(new Set([...shelf.list().map((x) => x.key).filter((k) => !want.includes(k)), ...using])); // đang tìm bản đối chứng cho bài sắp xóa thì thôi
    let gone = shelf.remove(want);
    // Bài vừa hát xong có khi còn đang được đọc nốt vài giây để chấm điểm, Windows chưa cho xóa: chờ rồi thử lại.
    for (let i = 0; gone.kept && i < 12; i++) { await wait(400); const more = shelf.remove(want); gone = { count: gone.count + more.count, bytes: gone.bytes + more.bytes, kept: more.kept }; }
    pushState({ videos: shelf.summary() });
    return gone;
  });
  handle('set-mode', (mode) => setMode(mode === 'extend' ? 'extend' : 'single'));
  handle('set-display', async (id) => {
    const d = readDisplays().find((x) => x.id === id);
    if (!d) return;
    saveSettings({ stageKey: keyOf(d) });
    if (state.mode === 'extend' && state.stageDisplay !== id) { await setMode('single', 'đổi màn hình chiếu'); await setMode('extend', 'đổi màn hình chiếu'); }
    pushState(displayState());
  });
  handle('phone', async (cmd) => {
    if (cmd.showQr !== undefined) saveSettings({ showQr: !!cmd.showQr });
    if (cmd.address) saveSettings({ address: String(cmd.address) });
    if (cmd.newCode) { saveSettings({ token: newToken(), tokenAt: Date.now() }); remote.setToken(settings.token); }
    await phoneState();
  });
  handle('get-state', () => ({ ...wholeState(), ...displayState() }));
  listen('score', onScore);
  listen('sing', (s) => { if (loaded?.notes?.length || loaded?.some) toStage({ name: 'sing', t: +s?.t || 0, midi: Number.isFinite(s?.midi) ? s.midi : null }); });
  listen('stage-rect', (r) => {
    rect = { x: Math.round(r.x), y: Math.round(r.y), width: Math.max(200, Math.round(r.width)), height: Math.max(120, Math.round(r.height)) };
    if (state.mode === 'single') placeStage();
  });
  listen('display-settings', () => { if (process.platform === 'win32') shell.openExternal('ms-settings:display-advanced'); });
  listen('sound-settings', () => { if (process.platform === 'win32') shell.openExternal('ms-settings:sound'); });
  listen('save-result', (key, value) => {
    if (!['mic', 'audioOutput', 'tape'].includes(key)) return;
    results.tests[key] = value;
    log('kết quả ' + key, key === 'tape' ? value : {});
  });
  listen('stage-status', onStageStatus);
}

// Báo trước sẽ chuyển bao nhiêu bài đi đâu, người dùng đồng ý mới làm.
function askMove(to) {
  if (to === state.store.path) return { same: true };
  if (to !== homeStore() && !place.usable(to)) throw new Error(tr('Không ghi được vào thư mục này. Hãy chọn thư mục khác.'));
  wished = to;
  return { to, ...shelf.summary() };
}
const backupFile = () => [{ name: tr('Bản sao KaraPC'), extensions: ['karapc'] }];
// Khôi phục: cài đặt lấy theo file, còn bài, danh sách và điểm thì gộp thêm vào những gì đang có.
function restore(text) {
  const data = backup.unpack(text), count = () => ({ songs: library.list('sung', '', 1e5).length, lists: library.lists().length, scores: library.board(0, 1e5).length }), before = count();
  // Thời gian giữ và dung lượng trong file có thể làm mất bài đang có trên máy, nên để nguyên mức hiện tại. Ngôn ngữ cũng giữ như đang dùng.
  const { keepHours: _k, roomGB: _r, lang: _l, ...next } = cleanOptions(data.settings);
  saveSettings({ ...next, ...(typeof data.settings.folder === 'string' && !settings.folder && { folder: data.settings.folder }) });
  library.merge(data.library);
  sendOptions(); showLists(); pushBoard();
  const after = count();
  return { at: data.at, songs: after.songs - before.songs, lists: after.lists - before.lists, scores: after.scores - before.scores };
}

let phoneTick = 0;
function onStageStatus(s) {
  if (s.wall) { results.tests.wall = s.wall; log('video nền', s.wall); return; }
  if (s.turn !== turn) return; // tin của bài trước đến muộn
  if (s.smooth) return strain.mode() === screenMode() ? strain.sample(s.smooth) : screenChanged(); // chỉ đổi tần số quét thì Windows không báo gì, nên tự so
  if (s.stuck !== undefined) return log('hình bị kẹt, đã tua nhẹ', { time: s.stuck });
  if (s.error) {
    log('lỗi phát', { code: s.error, type: loaded && loaded.type, refererMode });
    if (s.error === 153 && refererMode === 'loopback') {
      refererMode = 'appid';
      log('đổi cách khai báo Referer', { refererMode });
      return load(loaded, state.now, {}, true);
    }
    if (loaded?.videoId) return official(state.now, s.message, status.time);
    if (s.error === 'file' && state.now && isLocal(state.now) && !state.now.forced) { state.now.forced = true; return playFile(state.now, turn, true); }
  }
  const changed = s.state && s.state !== status.state;
  if (changed) log('trạng thái', { state: s.state, time: s.time });
  status = { ...status, ...s };
  if (status.state === 'playing') duel.plan(status.duration, loaded?.notes);
  if (s.pitch) { results.tests.key = s.pitch; save(); }
  if (s.title && state.now && (state.now.title === state.now.id || !state.now.title)) { state.now.title = s.title; pushState(); sendInfo(); }
  control.webContents.send('status', status);
  if (changed || Date.now() - phoneTick > 1000) { phoneTick = Date.now(); remote?.push(); }

  if (changed && s.state === 'ended') endSong();
  if (changed && s.state === 'error') {
    // Bài lỗi không được làm dừng cả buổi hát.
    pushState({ message: `${s.message || tr('Bài này không phát được.')}${queue.list().length ? tr(' Sẽ chuyển sang bài tiếp theo.') : ''}` });
    const mine = turn;
    if (queue.list().length) nextTimer = setTimeout(() => { if (turn === mine) playNext(); }, 4000);
  }
  if (changed && s.state === 'playing') fillAhead();
}

// Hai trang của phần mềm, và mọi thứ chúng cần biết ngay khi vừa mở.
async function openPages() { for (const [view, name] of [[stage, 'stage'], [control, 'control']]) await view.webContents.loadURL(`${origin}/ui/${name}.html`); }
async function showAll() {
  await phoneState();
  pushState({ ...displayState(), videos: shelf.summary(), sounds: sounds.list(), recordings: recordings.list(), lists: library.lists() });
  pushBoard();
  showStore();
  sendOptions();
  sendInfo();
  toStage({ name: 'duel', duel: duel.view() });
  toStage({ name: 'light', on: strain.easy() }); // có thể đã nhẹ tay từ trước khi trang này mở
  toStage({ name: 'idle', turn });
}
// Đổi ngôn ngữ: mở lại hai trang bằng tiếng mới, trang trên điện thoại tự mở lại khi thấy ngôn ngữ đã khác.
async function speak(lang) {
  if (lang === getLang()) return;
  setLang(lang); state.message = ''; log('đổi ngôn ngữ', { lang });
  await openPages(); await showAll();
}

app.whenReady().then(async () => {
  settingsBook = openStore(settingsFile(), { onError: (e) => log('không lưu được cài đặt', { message: e.message }) });
  settings = settingsBook.value || {};
  // Máy đang dùng bản chưa có lựa chọn ngôn ngữ thì giữ tiếng Việt. Máy mới cài thì theo Windows.
  settings.lang ??= Object.keys(settings).length ? 'vi' : guess(app.getPreferredSystemLanguages(), app.getLocaleCountryCode());
  if (SELFTEST) settings.lang = (process.argv.find((a) => a.startsWith('--selftest-lang=')) || '=vi').split('=')[1];
  setLang(settings.lang);
  // Không chắc bạn đã chọn mức nào thì không tự xóa bài nào, tới khi bạn chọn lại.
  if (!settingsBook.sure) { Object.assign(settings, { keepHours: 0, roomGB: 0 }); state.message = tr('File cài đặt bị hỏng nên phần mềm tạm không tự xóa bài đã tải. Hãy xem lại mục Bài đã tải ở thẻ Cài đặt.'); log('file cài đặt không đọc được', {}); }
  // Mã QR đổi sau mỗi buổi, nhưng giữ nguyên khi chỉ mở lại phần mềm giữa buổi.
  const same = settings.token && Date.now() - settings.tokenAt < HOURS_12;
  if (settings.liveScore === undefined && settings.scoring === false) settings.scoring = true; // bản cũ chỉ có một nút cho cả hai việc: tắt nó là không muốn thấy điểm lúc đang hát
  saveSettings({ scoring: true, liveScore: false, level: 'de', autoFx: true, fxVolume: 80, lane: true, autoSplit: false, autoGuide: true, voiceLevel: 0, record: false, mix: null, findKind: 'karaoke', wall: WALL, keepHours: 24, roomGB: 20, folder: '', store: '', fair: false, even: true, lag: 0, speaker: '', ticker: '', mood: '', theme: 'toi', back: 'den', light: 'giay', guest: false, pin: '', autoUpdate: true, autoExtend: true, ...settings, tokenAt: Date.now(), ...(same ? {} : { token: newToken() }), sessionAt: settings.sessionAt || Date.now(), ...(SELFTEST || settings.keepFrom ? {} : { keepFrom: Date.now() }) }); // keepFrom: lần đầu mở bản có cài đặt thời gian giữ, để các bài tải từ trước không mất ngay khi bạn chưa kịp chọn
  if (SELFTEST) { kept = { ...settings }; Object.assign(settings, { scoring: true, liveScore: true, level: 'vua', autoFx: true, lane: true, autoSplit: false, record: false, mix: null, folder: '', fair: false, even: true, lag: 0, speaker: '', ticker: '', mood: '', theme: 'toi', guest: false, pin: '' }); }

  server = createServer(__dirname);
  origin = `http://127.0.0.1:${await server.listen(47821)}`;
  const dir = app.getPath('userData');
  let lastPush = 0;
  const onProgress = (p) => {
    if (Date.now() - lastPush < 300) return;
    lastPush = Date.now();
    state.setup = p.step === 'tools' && [tr('bộ tách giọng'), tr('mô hình tách giọng')].includes(p.label) ? tr`Đang tải ${p.label} ${Math.round(p.percent)}%` : '';
    if (state.download?.label === tr(CHANGING) && state.now) state.download = { label: tr(CHANGING), percent: converter.progress(library.keyOf(state.now)) };
    if (p.step === 'tools' && state.download && !state.download.kind) state.download = { label: tr`Lần đầu chạy: đang tải công cụ ${p.label}`, percent: Math.round(p.percent) };
    pushState();
  };
  const test = SELFTEST ? require('./test/tu-kiem-tra') : null;
  tools = createTools({ dir, onProgress, onLog: log });
  test?.fakeTools?.(tools);
  search = test?.fakeSearch || createSearch({ tools });
  suggest = test?.fakeSuggest || createSuggest();
  hearing = createHearing({ tools, onChange: (load) => pushState({ hearing: load }), onLog: log });
  advise = test?.fakeAdvise || createAdvice({ tools, search });
  const book = path.join(dir, test ? 'thu-vien-kiem-tra.json' : 'thu-vien.json'); // tự kiểm tra không đụng vào danh sách bài của bạn
  if (test) for (const f of [book, book + '.cu']) fs.rmSync(f, { force: true });
  library = createLibrary({ file: book, onError: (e) => log('không lưu được danh sách bài', { message: e.message }) });
  if (!test) saveSettings({ sessionAt: library.sessionStart(settings.sessionAt, REST) });
  Object.assign(state.store, findStore());
  openStores(state.store.path, { test, onProgress });
  recordings = createRecordings({ dir, folder: path.join(app.getPath('music'), 'KaraPC'), tools, onChange: () => pushState({ recordings: recordings.list() }), onLog: log });
  recordings.sweep();
  folder = createFolder({ onChange: () => pushState({ folder: folder.view() }), onLog: log });
  sounds = createSounds({ folder: path.join(dir, 'tieng-co-vu'), server, onChange: () => pushState({ sounds: sounds.list() }) });
  tidyVideos();
  setInterval(() => { if (state.store.moving === null) tidyVideos(); recordings.sweep(); if (!state.now) turnSession(); }, 5 * 60 * 1000);
  updater = createUpdater({ dir: path.join(dir, 'cap-nhat'), latest: (o) => latest({ ...o, from: UPDATE_FROM }), canInstall: app.isPackaged && process.platform === 'win32', busy: () => status.state === 'playing' || !!state.download || queue.list().length > 0, onChange: (update) => pushState({ update }), onLog: log });
  updater.tidy();
  awake = createAwake({ blocker: powerSaveBlocker, playing: () => status.state === 'playing', projecting: () => state.mode === 'extend' && state.stageDisplay !== null });
  setInterval(() => awake.check(), 15 * 1000);
  cardInUse(app).then((card) => { results.card = card.name; log('card đang vẽ', card); }, () => {});
  strain = createStrain({ weak: settings.weak, card: () => results.card || '', onWeak: (weak) => saveSettings({ weak: weak.slice(-20) }), onChange: (easy, why) => { log(easy ? 'việc ngầm nhường cho màn chiếu' : 'việc ngầm chạy lại như thường', { why, screen: screenMode() }); partner.slow(easy); splitter.slow(easy); toStage({ name: 'light', on: easy }); pushState({ light: lightNow() }); } });
  if (!test || test.backdrop) backdrop = createBackdrop({ dir: path.join(dir, 'video-nen'), tools, busy: () => !downloader.idle(), onChange: (id) => { if (id === settings.wall) showWall(id); }, onLog: log });
  // Chuẩn bị công cụ ngay khi mở phần mềm để bài đầu tiên không phải chờ.
  if (!test?.offline) tools.ensure().then(() => tools.yt(['--version'])).catch((e) => log('chưa chuẩn bị được công cụ', { message: e.message }));

  const ses = session.defaultSession;
  const own = (url) => String(url || '').startsWith(origin);
  ses.setPermissionRequestHandler((wc, permission, cb, d) => cb(
    (['media', 'display-capture', 'speaker-selection'].includes(permission) && own(d.requestingUrl)) || permission === 'fullscreen'));
  ses.setPermissionCheckHandler((_wc, permission, from) => ['media', 'speaker-selection'].includes(permission) ? own(from) : permission === 'fullscreen');
  // Thu nhạc: chỉ bảng điều khiển xin được, và nguồn luôn là màn hình chiếu. enableLocalEcho giữ cho loa vẫn kêu trong lúc thu.
  ses.setDisplayMediaRequestHandler((req, cb) => {
    const from = stage.webContents.mainFrame;
    if (req.frame !== control.webContents.mainFrame) return cb(null);
    cb({ video: from, audio: from, enableLocalEcho: true });
  });
  ses.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube.com/*', 'https://www.youtube-nocookie.com/*'] }, (d, cb) => {
    if (refererMode === 'appid' && d.url.includes('/embed/')) d.requestHeaders.Referer = APP_REFERER;
    cb({ requestHeaders: d.requestHeaders });
  });

  win = new BaseWindow({ width: 1280, height: 820, minWidth: 1020, minHeight: 680, title: 'KaraPC', icon: LOGO, backgroundColor: barColors(lookNow()).color, autoHideMenuBar: true, titleBarStyle: 'hidden', titleBarOverlay: { ...barColors(lookNow()), height: BAR } });
  nameWindow(win); dressWindow();
  nativeTheme.on('updated', dressWindow); // Windows đổi sáng, tối
  if (!app.isPackaged) makeShortcut();
  control = makeView();
  stage = makeView();
  registerIpc();
  stage.webContents.on('did-finish-load', () => stageLoads++);
  stage.webContents.on('before-input-event', (_e, input) => {
    if (input.type !== 'keyDown' || input.control || input.alt || input.meta) return;
    if (input.key === 'Escape' && state.mode === 'extend') setMode('single', 'phím Esc');
    if (/^[1-9 nN+=-]$/.test(input.key)) { _e.preventDefault(); control.webContents.send('shortcut', { key: input.key, repeat: input.isAutoRepeat }); }
  });
  win.contentView.addChildView(control);
  win.contentView.addChildView(stage);
  const fit = () => { const [width, height] = win.getContentSize(); control.setBounds({ x: 0, y: 0, width, height }); };
  win.on('resize', fit);
  for (const name of ['query-session-end', 'session-end']) win.on(name, () => { leaving = true; });
  win.on('closed', () => { hearing.stop(); splitter.stopAll(); converter.stopAll(); backdrop?.stop(); if (!leaving && (settings.autoUpdate || comeBack)) updater.install({ reopen: comeBack }); app.exit(process.exitCode || 0); });
  fit();
  placeStage();
  if (!test && settings.autoExtend && displayState().stageTarget) setMode('extend', 'mở phần mềm').catch((e) => log('chưa chiếu được ra màn hình ngoài', { message: e.message })); // có màn hình ngoài thì chiếu luôn

  screen.on('display-added', () => { log('cắm màn hình', {}); pushState(displayState()); });
  screen.on('display-removed', (_e, d) => {
    log('rút màn hình', {});
    if (state.stageDisplay === d.id) setMode('single', 'rút màn hình');
    pushState(displayState());
  });

  screen.on('display-metrics-changed', screenChanged);

  await openPages();

  remote = createRemote({ root: __dirname, token: settings.token, pin: settings.pin, guestMode: () => !!settings.guest, snapshot: phoneSnapshot, act, search: (q, kind, page) => findSongs(q, KINDS.includes(kind) ? kind : undefined, page), hear: hearPhone, suggest: (q) => suggest(q), library: (kind, text) => openList(kind, text), shared: (code) => recordings.shared(code),
    onPhones: (count) => { state.phone.count = count; pushState(); } });
  try { state.phone.port = await remote.listen(47822); } catch (e) { log('không mở được cổng cho điện thoại', { message: e.message }); }
  try { state.phone.secure = await remote.listenSecure(47823, lockPhone(await lanAddresses())); } catch (e) { log('không mở được cổng micro cho điện thoại', { message: e.message }); }
  await showAll();
  setInterval(phoneState, 60 * 1000); // Wi-Fi đổi địa chỉ thì mã QR cũng đổi theo
  log('khởi động', { displays: state.displays });
  setTimeout(() => { const from = Date.now(); if (hearing.ready()) hearing.early().then(() => log('mở sẵn bộ nhận giọng nói', { ms: Date.now() - from }), (e) => log('chưa mở sẵn được bộ nhận giọng nói', { message: e.message })); }, 2000);
  if (test) {
    const before = new Set(shelf.list().map((x) => x.key));
    // Xong thì xóa các bài do tự kiểm tra tải về, để mục Đã tải chỉ có bài của bạn.
    const clean = async () => { stopCurrent(); for (const i of [...queue.list()]) queue.remove(i.qid); splitter.stopAll(); await wait(800); log('dọn bài của tự kiểm tra', shelf.remove(shelf.list().map((x) => x.key).filter((k) => !before.has(k)))); };
    test.run({ win, tools, folder, converter, restore, backup, sounds, toStage, act, openList, remote, state, results, queue, stage, control, downloader, library, splitter, shelf, partner, recordings, duel, search, addSong, setMode, moveStore, load, official, save, status: () => status, loaded: () => loaded, settings, readDisplays, backdrop, server, strain, wait })
      .catch((e) => { results.tests.loi = e.stack; save(); console.log(e.stack); return false; }).then(async (ok) => { await clean().catch((e) => log('chưa dọn được bài của tự kiểm tra', { message: e.message })); process.exitCode = ok ? 0 : 1; app.exit(process.exitCode); });
  }
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
