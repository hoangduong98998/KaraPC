import { tr, views, decimal, lang } from './lang.js';
import { detectPitch, hzToMidi, noteName, rmsDb, summarize } from '/lib/pitch.mjs';
import { LEVELS, PARTS, comment, createScorer, toScore } from '/lib/score.mjs';
import { drawQr } from './qr.js';
import { playDash } from './dash.js';
import { createTape } from '/lib/tape.mjs';
import { createEnding } from '/lib/ending.mjs';
import { createRecorder, createRecordings } from './record.js';
import { dress, icon, setIcon } from './icons.js';
import { onTap } from './tap.js';
import { createSingers, whoButton } from './singers.js';
const $ = (id) => document.getElementById(id);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };

dress();

// Chỉ vẽ lại danh sách chọn khi nó đổi, để danh sách đang mở không tự đóng.
function fill(select, options) {
  const key = JSON.stringify(options);
  if (select.dataset.key === key) return;
  select.dataset.key = key;
  select.replaceChildren(...options.map(([text, value, on]) => new Option(text, value, false, on)));
}

// ---------- Thẻ ----------
const TABS = ['songs', 'score', 'duel', 'record', 'cheer', 'phone', 'sound', 'about'];
function openTab(id) { enlarge(false); for (const t of TABS) { $(t).hidden = t !== id; $('tab-' + t).setAttribute('aria-selected', t === id); } }
for (const id of TABS) $('tab-' + id).onclick = () => openTab(id);
// Phóng to hình khi hát ngay trên màn hình này.
function enlarge(on) { document.body.classList.toggle('big', on); $('big').setAttribute('aria-pressed', on); $('big').title = $('big').ariaLabel = on ? tr('Thu nhỏ hình') : tr('Phóng to hình'); setIcon($('big'), on ? 'minimize-2' : 'maximize-2'); }
$('big').onclick = () => enlarge(!document.body.classList.contains('big'));

// ---------- Điều khiển bài đang hát ----------
let status = { state: 'idle', time: 0, duration: 0 }, statusAt = 0, state = null, seeking = false;
const act = async (name, args) => { const r = await kara.act(name, args); if (r.error) $('message').textContent = r.error; return r; };

for (const name of ['toggle', 'restart', 'skip']) $(name).onclick = () => act(name);
document.addEventListener('click', (e) => { const b = e.target.closest('[data-effect]'); if (b) act('effect', { effect: b.dataset.effect }); });
$('volume').oninput = (e) => act('volume', { value: +e.target.value });
$('seek').oninput = (e) => { seeking = true; e.target.style.setProperty('--p', `${e.target.value / 10}%`); };
$('seek').onchange = (e) => { seeking = false; if (status.duration) act('seek', { time: (e.target.value / 1000) * status.duration }); };
$('keyDown').onclick = () => act('key', { value: state.key - 1 });
$('keyUp').onclick = () => act('key', { value: state.key + 1 });
$('direct').onclick = () => { const kind = state?.download?.kind; if (kind === 'split') act('voice', { level: 1 }); else if (kind === 'score') act('skip'); else kara.playDirect(); };
$('single').onclick = () => kara.setMode('single');
$('extend').onclick = () => kara.setMode('extend');
$('target').onchange = (e) => kara.setDisplay(+e.target.value);
$('pick').onclick = () => kara.openFile();
$('slower').onclick = () => act('rate', { value: state.rate - 5 });
$('faster').onclick = () => act('rate', { value: state.rate + 5 });
$('tone').onclick = (e) => { const b = e.target.closest('button'); if (b) act('tone', { who: b.dataset.who }); };
$('soundSettings').onclick = () => kara.soundSettings();

const sendRect = () => { const r = $('slot').getBoundingClientRect(); kara.stageRect({ x: r.x, y: r.y, width: r.width, height: r.height }); };
new ResizeObserver(sendRect).observe($('slot'));
addEventListener('resize', sendRect);

// ---------- Bảng chọn nhanh tiếng và hình cổ vũ ----------
const SOUNDS = [['applause', tr('Vỗ tay'), 'hand'], ['cheer', tr('Hò reo'), 'megaphone'], ['whistle', tr('Huýt sáo'), 'wind'], ['drum', tr('Trống'), 'drum'], ['horn', tr('Kèn'), 'volume-2'], ['trombone', tr('Chê vui'), 'frown']];
const VISUALS = [['confetti', tr('Tung hoa'), 'party-popper'], ['fireworks', tr('Pháo hoa'), 'sparkles'], ['hearts', tr('Tim bay'), 'heart'], ['balloons', tr('Bóng bay'), 'balloon']];
let quick = null, quickKey = ''; // quick: bảng đang mở, 'sounds' hoặc 'visuals'
function openQuick(which) {
  quick = which === quick ? null : which; quickKey = '';
  for (const k of ['sounds', 'visuals']) $(`${k}Key`).setAttribute('aria-expanded', k === quick);
  $('quick').hidden = !quick; $('quick').dataset.kind = quick || '';
  document.body.classList.toggle('picking', !!quick); // đang phóng to hình thì hình nhường chỗ cho bảng, vì hình luôn nằm trên cùng
  showQuick(); sendRect();
}
function showQuick() {
  if (!quick || !state) return;
  const own = quick === 'sounds' ? state.sounds : [], key = JSON.stringify([quick, own, state.visual]); if (key === quickKey) return;
  quickKey = key;
  $('quickTitle').textContent = quick === 'sounds' ? tr('Âm thanh cổ vũ') : tr('Hiệu ứng trên màn chiếu');
  $('quickList').replaceChildren(...(quick === 'sounds' ? SOUNDS : VISUALS).map(([name, label, picture]) => {
    const n = KEYS.indexOf(name) + 1, b = el('button', { title: n ? tr`Phím ${n}` : '', disabled: quick === 'visuals' && !state.visual }, icon(picture), el('span', { textContent: label }), ...(n ? [el('kbd', { textContent: n })] : []));
    b.dataset.effect = name; return b;
  }), ...own.map((x) => { const b = el('button', { title: x.label }, icon(x.image ? 'image' : 'music'), el('span', { textContent: x.label })); b.dataset.effect = x.name; return b; }));
  $('quickNote').textContent = quick === 'visuals' && !state.visual ? tr('Bài này đang phát bằng YouTube nên chưa hiện được hình.') : '';
}
for (const k of ['sounds', 'visuals']) $(`${k}Key`).onclick = () => openQuick(k);
document.addEventListener('pointerdown', (e) => { if (quick && !e.target.closest('#quick, #soundsKey, #visualsKey')) openQuick(null); });
addEventListener('blur', () => { if (quick) openQuick(null); }); // bấm sang hình đang chiếu hoặc cửa sổ khác

// Phím tắt, trừ khi đang gõ chữ.
const KEYS = ['applause', 'cheer', 'whistle', 'drum', 'horn', 'trombone', 'confetti', 'fireworks', 'hearts'], DRAWN = '[data-effect=confetti], [data-effect=fireworks], [data-effect=hearts], [data-effect=balloons], #greetForm button';
function shortcut({ key, repeat }) {
  if (key === '+' || key === '=') act('key', { value: state.key + 1 });
  else if (key === '-') act('key', { value: state.key - 1 });
  else if (repeat) return; // giữ phím thì các lệnh dưới đây chỉ chạy một lần
  else if (/^[1-9]$/.test(key)) act('effect', { effect: KEYS[key - 1] });
  else if (key === ' ' && state.now) act('toggle');
  else if (key.toLowerCase() === 'n') act('skip');
}
kara.onShortcut((k) => { if (state) shortcut(k); }); // phím bấm khi đang đứng ở hình chiếu
let byMouse = false;
document.addEventListener('pointerdown', () => { byMouse = true; }, true);
document.addEventListener('keydown', (e) => {
  byMouse = false;
  if (e.key === 'Escape' && quick) { const from = $(`${quick}Key`); openQuick(null); from.focus(); return; }
  if (e.ctrlKey || e.altKey || e.metaKey || e.target.matches('input[type=text], select') || !state || document.querySelector('dialog[open]')) return;
  if (e.key === ' ') { if (e.target.matches('button, input[type=checkbox]')) return; e.preventDefault(); }
  shortcut(e);
});
// Bấm chuột xong thì bỏ chọn nút đó, để phím cách không bấm lại nó.
const letGo = (e) => { const x = document.activeElement; if (byMouse && x !== document.body && !x.matches('input[type=text]') && x.contains(e.target)) x.blur(); };
document.addEventListener('click', (e) => { if (e.target.closest('button')) letGo(e); });
document.addEventListener('change', letGo);

// ---------- Tìm bài, bài đã hát và yêu thích ----------
// Các mục ở trang Khám phá. Bấm vào là tìm theo loại đang chọn (karaoke, có lời hoặc tất cả).
const GENRES = [['Nhạc trẻ', '#c2255c'], ['Bolero', '#a8480c'], ['Trữ tình', '#7a2e8e'], ['Song ca', '#b3261e'], ['Nhạc Trịnh', '#1f6f54'], ['Rap Việt', '#3d3d3d'], ['Nhạc Hoa lời Việt', '#94690b'], ['Dân ca', '#3f6b1d'], ['Nhạc cách mạng', '#8f1d1d'], ['Nhạc xuân', '#c03a10'], ['Thiếu nhi', '#0b7285'], ['Nhạc Âu Mỹ', '#2f4a9e']];
const SINGERS = ['Sơn Tùng M-TP', 'Mỹ Tâm', 'Quang Lê', 'Lệ Quyên', 'Đan Trường', 'Hồ Ngọc Hà', 'Đàm Vĩnh Hưng', 'Như Quỳnh', 'Noo Phước Thịnh', 'Bích Phương', 'Khánh Ly', 'Tuấn Vũ', 'Phan Mạnh Quỳnh', 'Đen', 'HIEUTHUHAI', 'Hương Lan'];
let asked = 0, kind = 'home', findKind = 'karaoke', managing = false; // kind: danh sách đang mở, null là đang xem kết quả tìm. managing: đang chọn bài để xóa
const listing = () => !!kind && !['home', 'lists'].includes(kind); // đang xem một danh sách bài có sẵn
const say = (text, bad) => { $('findNote').textContent = text; $('findNote').classList.toggle('bad', !!bad); };
function openList(k) {
  kind = k; managing = false; picks.clear(); $('files').hidden = $('shelf').hidden = $('myLists').hidden = $('oneList').hidden = $('folderBar').hidden = true;
  for (const b of $('lists').children) if (b.dataset.kind) b.setAttribute('aria-pressed', b.dataset.kind === (k?.startsWith('list:') ? 'lists' : k));
  $('home').hidden = k !== 'home';
  if (k === 'home') { showResults([]); say(''); showRecent(); showAdvice(); }
}
// Gợi ý theo các bài vừa hát. Hỏi YouTube mất vài giây nên hiện sau, và chỉ hỏi lại khi đã hát bài khác.
let adviceFor = null, homeRound = 0;
async function showAdvice() {
  const { songs: sung = [] } = await kara.library('sung', ''), now = sung.filter((s) => s.type === 'youtube').slice(0, 3).map((s) => s.id).join();
  if (now === adviceFor) return;
  adviceFor = now;
  const { songs = [] } = await kara.library('advice', '');
  if (now !== adviceFor) return;
  if (!songs.length) adviceFor = null; // chưa lấy được thì lần sau hỏi lại
  $('adviceBox').hidden = !songs.length;
  $('advice').replaceChildren(...songs.slice(0, 8).map(songCard));
}
async function showRecent() {
  const { songs = [] } = await kara.library('sung', '');
  $('recentBox').hidden = !songs.length;
  $('recent').replaceChildren(...songs.slice(0, 4).map(songCard));
}
// Kết quả tìm chia thành từng trang, trang sau lấy tiếp từ YouTube khi cần.
let paging = null; // { text, kind, page, more } của kết quả đang xem
function showPager(note = '') {
  $('pager').hidden = !paging || kind !== null || !(paging.page || paging.more);
  if ($('pager').hidden) return;
  $('prevPage').disabled = !paging.page || paging.busy; $('nextPage').disabled = !paging.more || paging.busy;
  $('pageNote').textContent = note || tr`Trang ${paging.page + 1}`;
}
async function turnPage(step) {
  const from = paging, to = from.page + step, mine = ++asked;
  from.busy = true; showPager(tr`Đang lấy trang ${to + 1}...`);
  const r = await kara.find(from.text, from.kind, to);
  from.busy = false;
  if (mine !== asked) return;
  if (r.error || !r.songs.length) { if (!r.error) from.more = false; return showPager(r.error ? tr`Chưa lấy được. ${r.error}` : tr('Hết kết quả')); }
  paging = { ...from, page: r.page, more: r.more };
  showResults(r.songs); showPager();
}
$('prevPage').onclick = () => turnPage(-1);
$('nextPage').onclick = () => turnPage(1);
// Cuộn tới cuối trang thì lấy sẵn trang sau, bấm là có ngay.
new IntersectionObserver(([e]) => { if (e.isIntersecting && paging?.more && !paging.busy) kara.find(paging.text, paging.kind, paging.page + 1); }, { root: $('songs') }).observe($('pager'));
async function find(text) {
  text = text.trim();
  if (!text) return;
  $('heard').hidden = true;
  const mine = ++asked, link = /^https?:/i.test(text);
  closeSuggest(); openTab('songs'); openList(null); showResults([]);
  say(link ? tr('Đang đọc link...') : tr('Đang tìm trên YouTube...'));
  const r = await kara.find(text, findKind);
  if (mine !== asked) return;
  if (r.error) { say(link ? r.error : tr`Chưa tìm được. ${r.error}`, true); return; }
  if (r.added) { $('query').value = ''; typed(); openList('home'); say(tr('Đã thêm vào danh sách đã chọn.')); return; }
  paging = { text, kind: findKind, page: 0, more: !!r.more };
  showResults(r.songs); showPager();
  say(r.songs.length ? '' : tr('Không thấy bài nào. Thử gõ ngắn hơn hoặc thêm tên ca sĩ.'));
}
$('find').addEventListener('submit', (e) => { e.preventDefault(); find($('query').value); });
$('findKind').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  kara.options({ findKind: b.dataset.kind });
  findKind = b.dataset.kind;
  if (kind === null && $('query').value.trim()) find($('query').value); // đang xem kết quả thì tìm lại theo loại mới
};
const search = (text) => { $('query').value = text; typed(); find(text); };
$('genres').append(...GENRES.map(([name, color]) => { const b = el('button', { textContent: tr(name), onclick: () => search(name) }); b.style.setProperty('--c', color); return b; }));
$('singers').append(...SINGERS.map((name) => el('button', { textContent: name, onclick: () => search(name) })));
const NONE = { folder: tr('Trong thư mục này không có video hay nhạc.'), favorite: tr('Chưa có bài yêu thích. Bấm ngôi sao ở một bài để thêm.'), sung: tr('Chưa có bài nào đã hát.'), saved: tr('Chưa có bài nào đã tải. Bài bạn chọn sẽ được tải về và hiện ở đây.') };
// stay: vẽ lại vì danh sách vừa đổi, giữ nguyên chỗ đang xem.
async function showList(text = '', stay = false, fresh = false) {
  if (kind === 'lists') { asked++; showResults([]); showLists(true); return; }
  if (kind.startsWith('list:') && !showOneList()) { openList('lists'); showList(); return; }
  if (kind === 'folder') showFolder();
  if (fresh) say(tr('Đang đọc thư mục...'));
  const mine = ++asked, k = kind, { songs = [] } = await kara.library(k, text, managing, fresh);
  if (mine !== asked) return;
  const top = $('songs').scrollTop;
  $('files').hidden = !managing; $('shelf').hidden = k !== 'saved' || managing;
  if (managing) { showResults([]); files = songs; showFiles(); } else showResults(songs);
  if (stay) $('songs').scrollTop = top;
  if (k === 'folder' && (!state.folder.path || state.folder.missing)) { say(state.folder.path ? '' : tr('Bấm "Mở thư mục" rồi chọn thư mục có các bài của bạn. Phần mềm chỉ đọc thư mục đó, kể cả thư mục con, và nhớ cho lần sau.')); return; }
  if (!stay || !songs.length || k === 'folder') say(songs.length ? (k === 'folder' && !text && state.folder.count > songs.length ? tr`Đang hiện ${songs.length} bài đầu. Gõ tên bài vào ô tìm để tìm trong cả thư mục.` : '') : text ? tr('Không thấy bài nào khớp với chữ đang gõ.') : NONE[k] || tr('Danh sách này chưa có bài nào. Bấm nút "Thêm vào danh sách riêng" ở góc hình một bài.'));
}
$('lists').onclick = (e) => {
  const k = e.target.closest('button')?.dataset.kind;
  if (!k) return;
  asked++; $('query').value = ''; typed(); openList(k);
  if (k !== 'home') showList();
};

// ---------- Thư mục nhạc của bạn ----------
function showFolder() {
  const f = state.folder;
  $('folderBar').hidden = kind !== 'folder' || !f.path;
  $('folderText').textContent = f.missing ? tr`Không mở được ${f.path}. Có thể ổ đĩa chưa cắm hoặc thư mục đã đổi chỗ.` : `${f.path}${f.busy ? tr(' · đang đọc...') : tr` · ${f.count} bài`}`;
  $('reread').disabled = f.busy;
}
$('openFolder').onclick = async () => {
  const r = await kara.openFolder();
  if (r.canceled) return;
  asked++; $('query').value = ''; typed(); openTab('songs'); openList('folder');
  if (r.error) say(r.error, true); else showList();
};
$('reread').onclick = () => showList($('query').value.trim(), true, true);

// ---------- Danh sách riêng ----------
let listsKey = '';
function showLists(force) {
  const all = state.lists, key = JSON.stringify(all);
  if (kind !== 'lists') return;
  $('myLists').hidden = false;
  if (!force && (key === listsKey || $('listRows').querySelector('input'))) return; // đang sửa tên thì khoan vẽ lại
  listsKey = key;
  say(all.length ? '' : tr('Chưa có danh sách nào. Mỗi người có thể có một danh sách riêng để lần sau chọn nhanh.'));
  $('listRows').replaceChildren(...all.map((l) => {
    const small = (picture, label, onclick) => el('button', { className: 'small', title: label, ariaLabel: `${label}: ${l.name}`, onclick }, icon(picture));
    const row = el('li', {}, el('button', { className: 'open', onclick: () => { openList(`list:${l.id}`); showList(); } }, el('b', { textContent: l.name }), el('span', { textContent: tr`${l.count} bài` })),
      small('plus', tr('Thêm cả danh sách vào Đã chọn'), () => singList(l.id)),
      small('pencil', tr('Đổi tên'), () => { const name = el('input', { type: 'text', value: l.name, maxLength: 40, ariaLabel: tr('Tên danh sách'), onkeydown: (e) => { if (e.key === 'Enter') name.blur(); if (e.key === 'Escape') { name.value = l.name; name.blur(); } }, onblur: async () => { const v = name.value.trim(); if (v && v !== l.name) await act('list-name', { id: l.id, label: v }); showLists(true); } }); row.replaceChildren(name); name.select(); }),
      small('trash-2', tr('Xóa danh sách'), (e) => { const b = e.currentTarget; if (b.dataset.sure) return act('list-drop', { id: l.id }); b.dataset.sure = 1; b.className = 'sure'; b.replaceChildren(tr('Xóa?')); setTimeout(() => showLists(true), 4000); }));
    return row;
  }));
}
function showOneList() {
  const l = state.lists.find((x) => `list:${x.id}` === kind);
  $('oneList').hidden = !l;
  if (l) { $('listName').textContent = tr`${l.name} (${l.count} bài)`; $('listSing').disabled = !l.count; }
  return !!l;
}
async function singList(id) { const r = await act('list-sing', { id, ...forBoth() }); say(r.error || tr`Đã thêm ${r.count} bài vào Đã chọn.`, !!r.error); }
$('listBack').onclick = () => { openList('lists'); showList(); };
$('listSing').onclick = () => singList(kind.slice(5));
$('newList').onsubmit = async (e) => { e.preventDefault(); const r = await act('list-make', { label: $('newListName').value }); say(r.error || '', !!r.error); if (!r.error) { $('newListName').value = ''; openList(`list:${r.id}`); showList(); } };
// Hộp chọn danh sách cho một bài. pick: null là lưu tất cả bài đã chọn thành một danh sách.
let dialogPick = null;
async function openDialog(pick, title) {
  dialogPick = pick;
  $('listDialogTitle').textContent = pick ? tr('Thêm vào danh sách') : tr('Lưu thành danh sách');
  $('listSong').textContent = pick ? title : tr('Gồm bài đang hát và các bài đã chọn. Trùng tên với danh sách đang có thì thêm vào danh sách đó.');
  $('listNewName').value = pick ? '' : forWho(); $('listNote').textContent = '';
  await fillDialog();
  if (!$('listDialog').open) $('listDialog').showModal();
}
async function fillDialog() {
  const { lists = [] } = dialogPick ? await kara.listsOf(dialogPick) : {};
  $('listChoice').replaceChildren(...lists.map((l) => el('li', {}, el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: l.on, onchange: async (e) => { const r = await act('list-put', { ...dialogPick, id: l.id, on: e.target.checked }); $('listNote').textContent = r.error || ''; if (r.error) e.target.checked = !e.target.checked; } }), el('span', { textContent: l.name }), el('span', { className: 'muted', textContent: tr`${l.count} bài`, style: 'flex: none' })))));
}
$('listNew').onsubmit = async (e) => {
  e.preventDefault();
  const r = await act('list-make', { label: $('listNewName').value, ...(dialogPick || { from: 'queue' }) });
  $('listNote').textContent = r.error || '';
  if (r.error) return;
  $('listNewName').value = '';
  if (dialogPick) fillDialog(); else $('listDialog').close();
};
$('listDone').onclick = () => $('listDialog').close();
$('listDialog').onclick = (e) => { if (e.target === $('listDialog')) $('listDialog').close(); }; // bấm ra ngoài hộp
$('listDialog').onclose = () => { if (kind?.startsWith('list:')) showList($('query').value.trim(), true); };
$('saveQueue').onclick = () => openDialog(null);

// ---------- Xem và xóa bài đã tải ----------
const picks = new Set(), HOUR = 3600e3, DAY = 24 * HOUR;
let files = [], shelfKey = '';
const sizeText = (b) => (b >= 1e9 ? `${decimal((b / 1e9).toFixed(1))} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
function dayText(t) {
  const d = new Date(t), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / DAY), clock = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return days === 0 ? tr`${clock} hôm nay` : days === 1 ? tr`${clock} hôm qua` : tr`${clock} ngày ${lang === 'vi' ? `${d.getDate()}/${d.getMonth() + 1}` : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
}
const leftText = (until) => { const left = until - Date.now(); return left < HOUR ? tr('Sắp tự xóa') : left < 2 * DAY ? tr`Tự xóa sau ${Math.round(left / HOUR)} giờ` : tr`Tự xóa sau ${Math.round(left / DAY)} ngày`; };
const ORDER = { new: (a, b) => b.used - a.used, old: (a, b) => a.used - b.used, big: (a, b) => b.bytes - a.bytes, name: (a, b) => a.title.localeCompare(b.title, 'vi') };
function countPicks() {
  const free = files.filter((f) => !f.busy), on = free.filter((f) => picks.has(f.file));
  $('drop').disabled = !on.length;
  $('drop').lastElementChild.textContent = on.length ? tr`Xóa ${on.length} bài (${sizeText(on.reduce((a, f) => a + f.bytes, 0))})` : tr('Xóa');
  $('pickAll').disabled = !free.length;
  $('pickAll').checked = !!on.length && on.length === free.length; $('pickAll').indeterminate = !!on.length && on.length < free.length;
}
function showFiles() {
  files.sort(ORDER[$('filesBy').value]);
  for (const x of picks) if (!files.some((f) => f.file === x && !f.busy)) picks.delete(x);
  $('fileList').replaceChildren(...files.map((f) => {
    const box = el('input', { type: 'checkbox', checked: picks.has(f.file), disabled: f.busy, ariaLabel: tr`Chọn ${f.title}`, onchange: () => { if (box.checked) picks.add(f.file); else picks.delete(f.file); row.classList.toggle('on', box.checked); countPicks(); } });
    const facts = [tr`${f.sung ? tr('Hát') : f.video ? tr('Tải') : tr('Tách giọng')} lúc ${dayText(f.sung ? f.used : f.at)}`, f.singing ? tr('Đang phát') : f.busy ? tr('Đang chờ hát') : f.until ? leftText(f.until) : '', !f.video ? tr('Chỉ còn phần tiếng') : [f.split && tr('Đã tách giọng'), f.ref && tr('Có bản đối chứng')].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
    const row = el('li', { className: picks.has(f.file) ? 'on' : '' }, el('label', {}, box, el('div', { className: 'small' }, thumb(f.id)), el('div', { className: 'text' }, el('b', { textContent: f.title, title: f.title }), el('span', { textContent: facts }))), el('strong', { textContent: sizeText(f.bytes) }));
    return row;
  }));
  countPicks();
}
function manage(on) { managing = on; picks.clear(); showList($('query').value.trim()); }
$('manage').onclick = () => manage(true);
$('doneFiles').onclick = () => manage(false);
$('toFiles').onclick = () => { asked++; $('query').value = ''; typed(); openTab('songs'); openList('saved'); manage(true); };
$('filesBy').onchange = () => showFiles();
$('pickAll').onchange = (e) => { for (const f of files) if (!f.busy) { if (e.target.checked) picks.add(f.file); else picks.delete(f.file); } showFiles(); };
$('drop').onclick = async () => {
  const keys = files.filter((f) => !f.busy && picks.has(f.file)).map((f) => f.file);
  $('drop').disabled = true;
  const r = await kara.removeVideos(keys);
  picks.clear();
  await showList($('query').value.trim(), true);
  say(r.error || [r.count && tr`Đã xóa ${r.count} bài, lấy lại ${sizeText(r.bytes)}.`, r.kept && tr`Còn ${r.kept} bài chưa xóa được vì đang dùng, thử lại sau ít giây.`].filter(Boolean).join(' '), !!r.error);
};
// Mức mới làm mất bài thì hỏi lại trước khi đổi.
let keepWish = null;
async function keepSettings(change) {
  const o = { ...keepWish, ...change }, r = await kara.options(o);
  keepWish = r.ask ? o : null; $('keepAsk').hidden = !r.ask;
  if (r.ask) $('keepYes').scrollIntoView({ block: 'nearest' });
  for (const k of ['keepHours', 'roomGB']) if (keepWish && k in keepWish) $(k).value = keepWish[k];
  $('keepNote').textContent = r.error || (r.ask ? tr`Đổi sang mức này sẽ xóa ngay ${r.ask.count} bài (${sizeText(r.ask.bytes)}).` : r.count ? tr`Đã lưu và xóa ${r.count} bài, lấy lại ${sizeText(r.bytes)}.` : tr('Đã lưu.'));
}
$('keepYes').onclick = () => keepSettings({ sure: true });
$('keepNo').onclick = () => { keepWish = null; $('keepAsk').hidden = true; $('keepNote').textContent = tr('Đã giữ mức cũ.'); $('keepHours').value = state.options.keepHours; $('roomGB').value = state.options.roomGB; };
$('keepHours').onchange = (e) => keepSettings({ keepHours: +e.target.value });
$('roomGB').onchange = (e) => keepSettings({ roomGB: +e.target.value });
function showShelf(s) {
  const { count, bytes } = s.videos, { keepHours, roomGB } = s.options, used = tr`${count} bài, ${sizeText(bytes)}`;
  $('videos').textContent = count ? tr`Đang giữ ${used}${roomGB ? tr` trên tối đa ${roomGB} GB` : ''}.` : tr('Chưa có bài nào.');
  $('shelfText').textContent = `${count ? `${used}${roomGB ? tr` trên tối đa ${roomGB} GB` : ''}. ` : ''}${keepHours ? tr`Bài tự xóa sau ${keepHours === 24 ? tr('24 giờ') : tr`${keepHours / 24} ngày`} không hát.` : tr('Bài được giữ tới khi bạn xóa.')}`;
  $('toFiles').disabled = $('manage').disabled = !count;
  if (!keepWish) { $('keepHours').value = keepHours; $('roomGB').value = roomGB; }
  const key = JSON.stringify([s.videos, managing && [s.now?.id, s.queue.map((q) => q.id)]]);
  if (key === shelfKey) return;
  shelfKey = key;
  if (kind === 'saved' && !$('songs').hidden) showList($('query').value.trim(), true);
}

// Chỗ lưu bài đã tải.
let storeAsking = false;
function showStore({ path, own, missing, moving }) {
  const busy = moving !== null;
  $('storePath').textContent = path; $('storePath').title = path;
  $('storeHome').hidden = !own && !missing;
  $('storeBar').hidden = !busy; if (busy) $('storeBar').value = moving;
  for (const id of ['storePick', 'storeHome', 'storeOpen']) $(id).disabled = busy;
  if (busy) $('storeNote').textContent = tr`Đang chuyển các bài, ${moving}%. Đừng tắt phần mềm hay rút ổ đĩa.`;
  else if (missing && !storeAsking) $('storeNote').textContent = tr('Không mở được thư mục bạn đã chọn nên đang lưu tạm ở đây. Cắm lại ổ đĩa rồi mở lại KaraPC, hoặc bấm "Về mặc định".');
}
function askStore(r) {
  if (r.canceled) return;
  storeAsking = !r.error && !r.same; $('storeAsk').hidden = !storeAsking;
  $('storeNote').textContent = r.error || (r.same ? tr('Bài đang được lưu ở đây.') : tr`Chỗ mới: ${r.to}. ${r.count ? tr`${r.count} bài đang có (${sizeText(r.bytes)}) sẽ được chuyển sang.` : tr('Chưa có bài nào phải chuyển.')}`);
  if (storeAsking) $('storeAsk').scrollIntoView({ block: 'nearest' });
}
$('storePick').onclick = async () => askStore(await kara.storePick());
$('storeHome').onclick = async () => askStore(await kara.storeHome());
$('storeOpen').onclick = () => kara.storeOpen();
$('storeNo').onclick = () => { storeAsking = false; $('storeAsk').hidden = true; $('storeNote').textContent = ''; };
$('storeYes').onclick = async () => { storeAsking = false; $('storeAsk').hidden = true; const r = await kara.storeMove(); $('storeNote').textContent = r.error || tr('Đã đổi. Bài tải từ giờ sẽ nằm ở đây.'); };

// Gợi ý khi đang gõ: bài đã hát trước, rồi tới gợi ý của YouTube. Không cần dấu, hoặc chỉ cần chữ cái đầu với bài đã hát.
let typing = 0, hints = [], picked = -1;
const typed = () => { $('wipe').hidden = !$('query').value; };
function closeSuggest() { typing++; hints = []; picked = -1; $('suggest').hidden = true; $('query').setAttribute('aria-expanded', false); }
function showSuggest(text) {
  $('suggest').hidden = !hints.length;
  $('query').setAttribute('aria-expanded', !!hints.length);
  $('suggest').replaceChildren(...hints.map((h, i) => {
    const words = el('span'), same = h.text.toLowerCase().startsWith(text.toLowerCase()) ? text.length : 0;
    words.append(h.text.slice(0, same), el('b', { textContent: h.text.slice(same) }));
    const fillIn = el('button', { type: 'button', tabIndex: -1, title: tr('Đưa lên ô tìm để gõ tiếp'), ariaLabel: tr`Đưa "${h.text}" lên ô tìm`, onclick: (e) => { e.stopPropagation(); $('query').value = h.text + ' '; $('query').focus(); suggest(); } }, icon('arrow-up-left'));
    const row = el('li', { id: `hint${i}`, role: 'option', onclick: () => search(h.text) }, icon(h.song ? 'history' : 'search'), words, fillIn);
    row.setAttribute('aria-selected', i === picked);
    return row;
  }));
}
async function suggest() {
  typed();
  const text = $('query').value.trim(), mine = ++typing;
  if (text.length < 2 || /^https?:/i.test(text)) { closeSuggest(); return; }
  const { songs = [] } = await kara.library('sung', text);
  if (mine !== typing) return;
  const old = songs.slice(0, 3).map((s) => ({ text: s.title, song: true }));
  hints = [...old, ...hints.filter((h) => !h.song)].slice(0, 10); picked = -1; showSuggest(text);
  await new Promise((r) => setTimeout(r, 120));
  if (mine !== typing) return;
  const { list = [] } = await kara.suggest(text);
  if (mine !== typing) return;
  hints = [...old, ...list.filter((x) => !old.some((o) => o.text.toLowerCase() === x)).map((x) => ({ text: x }))].slice(0, 10);
  showSuggest(text);
}
$('query').oninput = () => { if (listing()) { typed(); showList($('query').value.trim()); } else suggest(); };
$('query').onfocus = () => { if ($('query').value.trim() && !listing() && !hints.length) suggest(); };
$('query').onkeydown = (e) => {
  if (e.key === 'Escape') return closeSuggest();
  if (!hints.length || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
  if (e.key === 'Enter') { if (picked >= 0) { e.preventDefault(); search(hints[picked].text); } return; }
  e.preventDefault();
  picked = e.key === 'ArrowDown' ? (picked + 1) % hints.length : (picked <= 0 ? hints.length : picked) - 1;
  [...$('suggest').children].forEach((row, i) => row.setAttribute('aria-selected', i === picked));
  $('query').setAttribute('aria-activedescendant', `hint${picked}`);
};
$('wipe').onclick = () => { $('query').value = ''; typed(); closeSuggest(); $('query').focus(); if (listing()) showList(); else if (kind !== 'lists') openList('home'); };
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#find')) closeSuggest(); });

// ---------- Tìm bằng giọng nói ----------
// Bấm micro rồi nói tên bài. Nói xong thì tự dừng, máy đổi thành chữ rồi tìm luôn.
let talk = null, talkTimer = null; // talk: { stop } khi đang nghe
function talking(text, { live = false, gone = 0 } = {}) {
  clearTimeout(talkTimer);
  $('talking').hidden = !text; $('talking').classList.toggle('live', live); $('talking').lastElementChild.textContent = text;
  $('talk').setAttribute('aria-pressed', live);
  if (gone) talkTimer = setTimeout(() => talking(''), gone);
}
const loading = (load) => (load ? tr`Lần đầu dùng: đang tải bộ nhận giọng nói (${load.mb} MB), ${load.percent}%` : tr('Lần đầu dùng: đang tải bộ nhận giọng nói...'));
async function listen() {
  if (!analyser) return talking(NO_MIC, { gone: 5000 });
  closeSuggest();
  if (!(await kara.hearReady()).ready) {
    talking(loading(state.hearing));
    const r = await kara.hear();
    return talking(r.error ? tr`Chưa tải được. ${r.error}` : tr('Đã tải xong. Bấm micro rồi nói tên bài.'), { gone: 8000 });
  }
  kara.hear(); // mở sẵn mô hình trong lúc bạn nói
  const node = new AudioWorkletNode(ctx, 'tape', { numberOfInputs: 1, numberOfOutputs: 1, channelCountMode: 'max' }), parts = [], ended = createEnding(); let rate = 16000;
  const keep = await new Promise((done) => {
    talk = { stop: (keep = true) => done(keep) };
    node.port.onmessage = ({ data }) => {
      parts.push(data.pcm); rate = data.rate;
      let sum = 0; for (const x of data.pcm) sum += (x / 32768) ** 2;
      const level = Math.sqrt(sum / data.pcm.length);
      $('talking').firstElementChild.style.setProperty('--v', Math.min(1, Math.max(0, (20 * Math.log10(level + 1e-5) + 60) / 45)).toFixed(2));
      if (ended(level, data.pcm.length / data.rate)) done(true);
    };
    source.connect(node); node.connect(ctx.destination); node.port.postMessage({ hold: false });
    talking(tr('Đang nghe. Nói tên bài hoặc ca sĩ...'), { live: true });
  });
  talk = null; node.port.onmessage = null; node.port.postMessage({ hold: true }); try { source.disconnect(node); } catch { /* vừa đổi micro */ } node.disconnect();
  if (!keep) return talking('');
  talking(tr('Đang đổi giọng nói thành chữ...'));
  // Micro 44,1 kHz cho ra 14,7 kHz, mô hình cần đúng 16 kHz.
  const all = new Int16Array(parts.reduce((a, p) => a + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  const step = rate / 16000, pcm = step === 1 ? all : Int16Array.from({ length: Math.floor((all.length - 1) / step) }, (_, i) => { const x = i * step, k = Math.floor(x); return all[k] + (all[k + 1] - all[k]) * (x - k); });
  const r = await kara.hear(pcm);
  if (r.error || !r.text) return talking(r.error || tr('Không nghe rõ. Bấm micro rồi nói gần hơn.'), { gone: 5000 });
  talking(''); search(r.text);
  doubt(r);
}
$('talk').onclick = () => { if (talk) talk.stop(); else if ($('talking').hidden || talkTimer) listen().catch((e) => { talk = null; talking(e.message, { gone: 5000 }); }); };
// Nghe nhầm một hai chữ là chuyện thường, nên hỏi YouTube xem câu gần giống mà người ta hay tìm là gì.
async function doubt({ text, other, clear }) {
  const mine = asked, [same, second] = await Promise.all([text, other].map(async (q) => (q ? (await kara.suggest(q)).list || [] : []))), list = [...new Set([...same.filter((x) => x !== text.toLowerCase()).slice(0, 2), ...(second.length ? second.slice(0, 1) : clear ? [other] : [])])];
  if (mine !== asked || !list.length) return;
  $('heard').hidden = false; $('heard').lastElementChild.replaceChildren(...list.map((x) => el('button', { className: 'link', textContent: x, onclick: () => search(x) })));
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') talk?.stop(false); });

const blank = (e) => { e.target.style.visibility = 'hidden'; };
const thumb = (id) => el('img', { src: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '', alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', onerror: blank });
const star = (b, on) => { setIcon(b, 'star'); b.title = b.ariaLabel = on ? tr('Bỏ khỏi yêu thích') : tr('Thêm vào yêu thích'); b.classList.toggle('on', !!on); };
// Một bài: hình lớn, tên bài và dấu cộng, theo màn hình tìm của YouTube trên điện thoại.
function songCard(s) {
  const pick = s.key ? { key: s.key } : { song: s };
  const mark = el('button', { className: 'star', onclick: async () => { if (!(await act('favorite', { ...pick, on: !s.favorite })).error) star(mark, s.favorite = !s.favorite); } });
  star(mark, s.favorite);
  const into = el('button', { className: 'into', title: tr('Thêm vào danh sách riêng'), ariaLabel: tr`Thêm vào danh sách riêng: ${s.title}`, onclick: () => openDialog(pick, s.title) }, icon('list-plus'));
  // Bấm dấu cộng hay bấm vào hình đều là thêm bài. Vừa thêm xong mà bấm tiếp thì bỏ qua, để bấm đúp vào hình không thành hai bài.
  let busy = false;
  const add = async () => {
    if (busy) return;
    busy = true;
    const r = await act('add', { ...pick, ...forBoth() });
    if (r.error) { busy = false; say(r.error, true); return; }
    setIcon(plus, 'check'); card.classList.add('done');
    setTimeout(() => { busy = false; setIcon(plus, 'plus'); card.classList.remove('done'); }, 1500);
  };
  const plus = el('button', { className: 'add primary', title: tr('Thêm vào Đã chọn'), ariaLabel: tr`Thêm ${s.title}`, onclick: add });
  setIcon(plus, 'plus');
  const small = kind === 'folder', now = el('button', { className: 'now', title: tr('Hát ngay'), ariaLabel: tr`Hát ngay: ${s.title}`, onclick: async () => { const r = await act('add', { ...pick, ...forBoth(), now: true }); if (r.error) say(r.error, true); } }, icon('play'), ...(small ? [] : [tr('Hát ngay')]));
  const more = s.times ? tr`Đã hát ${s.times} lần` : [s.channel, s.views ? views(s.views) : ''].filter(Boolean).join(' · ');
  const text = el('div', { className: 'text' }, el('b', { textContent: s.title, title: s.title }), el('span', { textContent: more, title: more }));
  if (small) now.className = into.className = ''; // file trong thư mục không có hình nên hiện thành dòng gọn
  const shot = !small && el('div', { className: 'shot', title: tr('Bấm vào hình để thêm vào Đã chọn') }, s.id ? thumb(s.id) : el('div', { className: 'none' }, icon('music')), ...(s.duration ? [el('span', { textContent: fmt(s.duration) })] : []), el('em', {}, icon('check'), tr('Đã thêm')), into, mark, now);
  const card = el('li', {}, ...(small ? [icon('music'), text, mark, into, now, plus] : [shot, text, plus]));
  if (shot) onTap(shot, add);
  return card;
}
function showResults(songs) {
  $('pager').hidden = true;
  $('results').hidden = !songs.length; $('results').classList.toggle('rows', kind === 'folder');
  $('results').replaceChildren(...songs.map(songCard));
  $('songs').scrollTop = 0;
}
$('nowStar').onclick = () => { if (state.now) act('favorite', { key: state.now.key, on: !state.now.favorite }); };

// ---------- Hàng chờ ----------
const forWho = () => $('forWho').value.trim(), forBoth = () => ({ by: forWho(), by2: $('forMate').value.trim() }); // tên một hoặc hai người được chọn bài giúp, ghi cạnh bài
// Ghi lại ai hát một bài đang chờ hoặc đang hát. Người vừa hát hiện trước trong các tên có sẵn.
const singers = createSingers({ typing: true, save: async (s, by, by2) => (await kara.act('singers', { qid: s.qid, by, by2 })).error });
let whoByMouse = false;
document.addEventListener('close', (e) => { if (e.target.id === 'whoDialog' && whoByMouse) document.activeElement?.blur(); }, true); // mở bằng chuột thì đóng xong bỏ chọn nút, để phím cách dừng nhạc chứ không mở lại hộp
const askWho = (s) => { whoByMouse = byMouse; singers.open(s, [...new Set([...state.queue.flatMap((q) => [q.by, q.by2]), ...[...state.names].reverse()].filter(Boolean))].slice(0, 12)); };
$('fair').onclick = () => kara.options({ fair: !state.options.fair });
// Kéo một bài tới chỗ khác. Trong lúc kéo thì khoan vẽ lại danh sách.
let lifted = null;
const marks = () => { for (const li of $('queue').children) li.classList.remove('before', 'after'); };
$('queue').addEventListener('dragstart', (e) => { const li = e.target.closest?.('li'); if (!li) return; lifted = +li.dataset.qid; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', li.dataset.qid); setTimeout(() => li.classList.add('lift')); });
const under = (e) => { const li = e.target.closest?.('#queue > li'); if (!li || +li.dataset.qid === lifted) return null; const r = li.getBoundingClientRect(); return { li, after: e.clientY > r.y + r.height / 2 }; };
$('queue').addEventListener('dragover', (e) => { if (lifted === null) return; e.preventDefault(); marks(); const to = under(e); to?.li.classList.add(to.after ? 'after' : 'before'); });
$('queue').addEventListener('drop', (e) => {
  const to = under(e); if (lifted === null || !to) return;
  e.preventDefault();
  const rest = state.queue.map((q) => q.qid).filter((q) => q !== lifted);
  act('place', { qid: lifted, to: rest.indexOf(+to.li.dataset.qid) + (to.after ? 1 : 0) });
});
$('queue').addEventListener('dragend', () => { lifted = null; marks(); queueKey = ''; showQueue(state.queue); });
const splitText = (s) => (!s.noVoice ? '' : s.splitFailed ? tr('Chưa tách được giọng') : s.split === 100 ? tr('Đã tắt giọng ca sĩ') : s.split === null ? tr('Chờ tách giọng') : tr`Đang tách giọng ${s.split}%`);
const readiness = (s) => (s.type === 'file' ? (s.failed ? tr('Không đọc được file này') : s.ready ? tr('File trên máy') : tr`Đang chuyển đổi ${s.percent}%`) : s.ready ? tr('Đã tải') : s.failed ? tr('Chưa tải được, sẽ thử lại khi hát') : s.percent !== null ? tr`Đang tải ${s.percent}%` : tr('Chờ tải'));
let queueKey = '';
function showQueue(queue) {
  const key = JSON.stringify(queue);
  if (key === queueKey || lifted !== null) return; // không vẽ lại khi không đổi, để nút không bị mất giữa lúc bấm
  queueKey = key;
  $('count').textContent = queue.length || '';
  $('empty').hidden = queue.length > 0;
  $('saveQueue').disabled = !queue.length;
  $('queue').replaceChildren(...queue.map((s, i) => {
    const button = (label, picture, name, args, disabled) => el('button', { title: label, ariaLabel: `${label}: ${s.title}`, disabled, onclick: () => act(name, { qid: s.qid, ...args }) }, icon(picture));
    const row = el('li', { draggable: true, title: tr('Kéo để đổi chỗ') }, el('i', { textContent: i + 1 }),
      el('div', { className: 'text' }, el('b', { textContent: s.title, title: s.title }), el('span', {}, whoButton(s, () => askWho(s)), [readiness(s), splitText(s), s.guide].filter(Boolean).map((x) => ` · ${x}`).join(''))),
      el('div', { className: 'do' }, button(tr('Hát ngay'), 'play', 'play'), button(tr('Đưa lên'), 'arrow-up', 'move', { step: -1 }, i === 0), button(tr('Đưa xuống'), 'arrow-down', 'move', { step: 1 }, i === queue.length - 1), button(tr('Bỏ khỏi danh sách'), 'x', 'remove'),
        ...(s.singer ? [el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: s.noVoice, onchange: (e) => act('split', { qid: s.qid, on: e.target.checked }) }), tr('Tắt giọng ca sĩ'))] : [])));
    row.dataset.qid = s.qid;
    return row;
  }));
}

// ---------- Điện thoại ----------
let qrUrl = null;
function showPhone(p) {
  if (p.url !== qrUrl) { qrUrl = p.url; drawQr($('qr'), p.url); }
  $('phoneUrl').textContent = p.url ? tr`Hoặc mở địa chỉ ${p.url}` : tr('Máy tính chưa vào mạng nào nên chưa có mã QR.');
  $('phoneCount').textContent = p.count ? tr`Đang có ${p.count} điện thoại kết nối.` : tr('Chưa có điện thoại nào kết nối.');
  $('showQr').checked = p.showQr;
  $('addressBox').hidden = p.addresses.length < 2;
  fill($('address'), p.addresses.map((a) => [`${a.name} (${a.address})`, a.address, a.address === p.address]));
}
$('showQr').onchange = (e) => kara.phone({ showQr: e.target.checked });
$('address').onchange = (e) => kara.phone({ address: e.target.value });
$('newCode').onclick = () => kara.phone({ newCode: true });
$('pinForm').onsubmit = async (e) => { e.preventDefault(); const v = $('pin').value.trim(), r = await kara.options({ pin: v }); $('pinNote').textContent = r.error || (v ? tr('Đã lưu mã PIN. Chủ phòng nhập mã này trong mục Điều khiển trên điện thoại.') : tr('Đã bỏ mã PIN, điện thoại nào cũng điều khiển được.')); };
$('guest').onchange = async (e) => { const r = await kara.options({ guest: e.target.checked }); if (r.error) { $('pinNote').textContent = r.error; e.target.checked = false; $('pin').focus(); } };

// ---------- Điểm và cổ vũ ----------
$('scoring').onchange = (e) => kara.options({ scoring: e.target.checked });
$('liveScore').onchange = (e) => kara.options({ liveScore: e.target.checked });
$('lane').onchange = (e) => kara.options({ lane: e.target.checked });
$('autoSplit').onchange = (e) => kara.options({ autoSplit: e.target.checked });
$('voice').onclick = (e) => { const b = e.target.closest('button'); if (b) act('voice', { level: +b.dataset.voice }); };
$('autoGuide').onchange = (e) => kara.options({ autoGuide: e.target.checked });
$('autoFx').onchange = (e) => kara.options({ autoFx: e.target.checked });
$('level').onclick = (e) => { const b = e.target.closest('button'); if (b) kara.options({ level: b.dataset.level }); };
$('fxVolume').oninput = (e) => kara.options({ fxVolume: +e.target.value });
$('fxVolume').onchange = () => act('effect', { effect: 'applause' }); // nghe thử mức vừa chỉnh
$('soundFolder').onclick = () => kara.soundFolder();
$('greetForm').onsubmit = async (e) => { e.preventDefault(); const r = await act('greet', { text: $('greetText').value }); $('greetNote').textContent = r.error || ''; };
$('tickerForm').onsubmit = async (e) => { e.preventDefault(); const r = await kara.options({ ticker: $('ticker').value }); $('tickerNote').textContent = r.error || ($('ticker').value.trim() ? tr('Đã lưu. Chữ chạy ở mép trên màn hình chờ và thẻ điểm.') : tr('Đã tắt chữ chạy.')); };
$('mood').onclick = (e) => { const b = e.target.closest('button'); if (b) kara.options({ mood: b.dataset.mood }); };
const BACKS = [['tron', tr('Đen trơn')], ['ruou', tr('Đỏ rượu')], ['dem', tr('Xanh đêm')], ['ngoc', tr('Xanh ngọc')], ['den', tr('Đèn sân khấu')], ['loa', tr('Lưới loa')], ['song', tr('Sóng nhạc')], ['trong', tr('Trống đồng')]];
const LIGHTS = [['trang', tr('Trắng ngà')], ['dao', tr('Hồng đào')], ['troi', tr('Trời xanh')], ['com', tr('Cốm non')], ['giay', tr('Giấy dó')], ['gach', tr('Gạch bông')], ['khuong', tr('Khuông nhạc')], ['mai', tr('Hoa mai')]];
$('back').append(...[['back', BACKS], ['light', LIGHTS]].map(([option, list]) => { const box = el('div', {}, el('span', { textContent: option === 'light' ? tr('Khi Windows để sáng') : tr('Khi Windows để tối') })); box.dataset.option = option; box.append(...list.map(([id, name]) => { const b = el('button', { type: 'button' }), art = el('i'); b.dataset.back = art.dataset.nen = id; b.append(art, name); return b; })); return box; }));
$('back').onclick = (e) => { const b = e.target.closest('button'); if (b) kara.options({ [b.parentNode.dataset.option]: b.dataset.back }); };
$('theme').onclick = (e) => { const b = e.target.closest('button'); if (b) kara.options({ theme: b.dataset.theme }); };
$('lang').onclick = async (e) => { const b = e.target.closest('button'); if (!b) return; const r = await kara.options({ lang: b.dataset.lang }); $('langNote').textContent = r?.error || ''; };
for (const b of $('lang').children) b.setAttribute('aria-pressed', b.dataset.lang === lang);
$('even').onchange = (e) => kara.options({ even: e.target.checked });
$('lag').oninput = (e) => { $('lagText').textContent = lagName(+e.target.value); kara.options({ lag: +e.target.value }); };
const lagName = (ms) => (ms ? tr`${decimal((ms / 1000).toFixed(2))} giây` : tr('Không'));
$('speaker').onchange = (e) => kara.options({ speaker: e.target.value });
$('backup').onclick = async () => { const r = await kara.backup(); if (!r.canceled) $('backupNote').textContent = r.error || tr`Đã lưu vào ${r.file}`; };
$('restore').onclick = async () => {
  const r = await kara.restore(); if (r.canceled) return;
  const got = !r.error && [r.songs && tr`${r.songs} bài đã hát`, r.lists && tr`${r.lists} danh sách`, r.scores && tr`${r.scores} lần chấm điểm`].filter(Boolean).join(', ');
  $('backupNote').textContent = r.error || tr`Đã khôi phục cài đặt${got ? tr`, thêm ${got}` : ''}. Những gì đang có trên máy vẫn còn.`;
};
$('boardKind').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; boardKind = b.dataset.kind; for (const x of $('boardKind').children) x.setAttribute('aria-pressed', x === b); boardKey = ''; showScores(state); };
$('wallForm').onsubmit = async (e) => { e.preventDefault(); const r = await kara.options({ wall: $('wall').value }); $('wallNote').textContent = r.error || ($('wall').value.trim() ? tr('Đã lưu. Video hiện sau khi tải xong, lúc không có bài nào đang hát.') : tr('Đã tắt video nền.')); };

// Buổi mới và xóa hết điểm.
let sessionWas = 0; // lúc bắt đầu của buổi trước, để bấm nhầm thì quay lại được
$('newSession').onclick = async () => { const { was } = await kara.sessionNew(); sessionWas = was; $('undoSession').hidden = false; $('clearAsk').hidden = true; $('boardNote').textContent = tr('Đã bắt đầu buổi mới. Điểm cũ vẫn còn ở "Theo người" và "Theo bài".'); };
$('undoSession').onclick = () => { $('boardNote').textContent = ''; $('undoSession').hidden = true; kara.sessionNew(sessionWas); sessionWas = 0; };
$('clearScores').onclick = () => { $('undoSession').hidden = true; $('clearAsk').hidden = false; $('boardNote').textContent = tr`Xóa ${state.scored} điểm trong mọi bảng xếp hạng? Xóa rồi thì không lấy lại được.`; $('clearNo').focus(); };
$('clearNo').onclick = () => { $('clearAsk').hidden = true; $('boardNote').textContent = ''; };
$('clearYes').onclick = async () => { $('clearAsk').hidden = true; const r = await kara.scoresClear(); sessionWas = 0; $('boardNote').textContent = r.error || tr`Đã xóa ${r.count} điểm.`; };

let boardKey = '', soundKey = '', boardKind = 'buoi', namesKey = '';
// Xếp hạng từ trước tới nay, theo người hoặc theo bài.
async function showTop() {
  const k = boardKind, { rows = [] } = await kara.top(k);
  if (k !== boardKind) return;
  $('boardEmpty').hidden = rows.length > 0; $('boardEmpty').textContent = tr('Chưa có điểm. Hát hết một bài là có tên ở đây.');
  $('top').replaceChildren(...rows.map((x, i) => el('li', {}, el('b', { textContent: i + 1 }), el('div', { className: 'text' }, el('b', { textContent: k === 'nguoi' ? x.by : x.title, title: x.title }), el('span', { className: 'muted', textContent: [k === 'nguoi' ? [x.title, x.mate && tr`hát cùng ${x.mate}`].filter(Boolean).join(', ') : x.by || tr('Chưa có tên'), x.times > 1 && tr`${x.times} lượt, trung bình ${x.average}`].filter(Boolean).join(' · ') })), el('strong', { textContent: x.score }))));
}
function showScores(s) {
  $('scoring').checked = s.options.scoring;
  $('liveScore').checked = s.options.scoring && s.options.liveScore; $('liveScore').disabled = !s.options.scoring;
  $('liveHint').textContent = !s.options.scoring ? tr('Đang tắt chấm điểm nên hết bài cũng không có điểm.') : s.options.liveScore ? tr('Điểm hiện ở góc màn hình trong lúc hát, và hiện đầy đủ khi hết bài.') : tr('Máy chấm trong lúc hát, hết bài mới hiện điểm.');
  $('autoFx').checked = s.options.autoFx;
  $('lane').checked = s.options.lane;
  $('autoSplit').checked = s.options.autoSplit;
  $('autoGuide').checked = s.options.autoGuide; $('autoUpdate').checked = s.options.autoUpdate; $('autoExtend').checked = s.options.autoExtend;
  findKind = s.options.findKind || 'karaoke';
  for (const b of $('findKind').children) b.setAttribute('aria-pressed', b.dataset.kind === findKind);
  if (document.activeElement !== $('wall') && $('wall').dataset.is !== s.options.wall) { $('wall').dataset.is = s.options.wall; $('wall').value = s.options.wall ? `https://www.youtube.com/watch?v=${s.options.wall}` : ''; }
  for (const b of $('level').children) b.setAttribute('aria-pressed', b.dataset.level === s.options.level);
  if (document.activeElement !== $('fxVolume')) $('fxVolume').value = s.options.fxVolume;
  const own = JSON.stringify(s.sounds);
  if (own !== soundKey) { soundKey = own; $('ownSounds').replaceChildren(...s.sounds.map((x) => { const b = el('button', { textContent: x.label, title: x.label }); b.dataset.effect = x.name; return b; })); }
  Object.assign(document.documentElement.dataset, s.look);
  const auto = s.options.theme === 'may', option = s.look.theme === 'sang' ? 'light' : 'back'; // theo Windows thì chọn trước kiểu nền cho cả hai
  for (const box of $('back').children) { box.hidden = !auto && box.dataset.option !== option; box.classList.toggle('named', auto); for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.back === s.options[box.dataset.option]); }
  for (const [id, value] of [['theme', s.options.theme], ['mood', s.options.mood]]) for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset[id] === value);
  $('even').checked = s.options.even; $('guest').checked = s.options.guest; $('fair').setAttribute('aria-pressed', !!s.options.fair);
  if (document.activeElement !== $('lag')) { $('lag').value = s.options.lag; $('lagText').textContent = lagName(s.options.lag); }
  for (const id of ['ticker', 'pin']) if (document.activeElement !== $(id) && $(id).dataset.is !== s.options[id]) $(id).value = $(id).dataset.is = s.options[id];
  showSpeakers();
  const people = [...new Set([...s.names, ...s.queue.flatMap((q) => [q.by, q.by2]).filter(Boolean)])], named = JSON.stringify(people);
  if (named !== namesKey) { namesKey = named; $('names').replaceChildren(...people.map((n) => new Option(n))); }
  $('board').hidden = boardKind !== 'buoi'; $('top').hidden = boardKind === 'buoi';
  $('newSession').disabled = !s.board.length; $('clearScores').disabled = !s.scored; if (!s.scored) $('clearAsk').hidden = true;
  if (s.board.length) { $('undoSession').hidden = true; if (sessionWas) { sessionWas = 0; $('boardNote').textContent = ''; } }
  const key = JSON.stringify([boardKind, s.board, s.scored]);
  if (key === boardKey || $('board').querySelector('input:focus')) return; // đang gõ tên thì khoan vẽ lại
  boardKey = key;
  if (boardKind !== 'buoi') { showTop(); return; }
  $('boardEmpty').hidden = s.board.length > 0; $('boardEmpty').textContent = s.scored ? tr('Buổi này chưa có điểm. Nghỉ hát quá 6 tiếng thì phần mềm tự sang buổi mới.') : tr('Chưa có điểm. Hát hết một bài là có tên ở đây.');
  $('board').replaceChildren(...s.board.map((x, i) => {
    const field = (value, placeholder, ariaLabel) => { const e = el('input', { type: 'text', value: value || '', placeholder, maxLength: 24, ariaLabel, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, onchange: () => { const names = [one.value, two.value]; setTimeout(() => kara.scoreName(x.n, ...names)); } }); e.setAttribute('list', 'names'); return e; };
    const one = field(x.by, tr('Tên người hát'), tr`Tên người hát bài ${x.title}`), two = field(x.by2, tr('Hát cùng?'), tr`Tên người hát cùng bài ${x.title}`);
    return el('li', {}, el('b', { textContent: i + 1 }), el('div', { className: 'text' }, el('div', { className: 'pairs' }, one, two), el('span', { className: 'muted', textContent: tr`${x.title} · mức ${tr(LEVELS[x.level]?.name || 'Vừa').toLowerCase()}`, title: x.title })),
      el('strong', { textContent: x.score }), el('button', { title: tr('Xóa điểm này'), ariaLabel: tr`Xóa điểm bài ${x.title}`, onclick: () => kara.scoreRemove(x.n) }, icon('x')));
  }));
}

// Mỗi lượt hát (round) có một bộ chấm riêng. Thi hát chung một bài thì có hai bộ, mỗi bên một bộ.
let scorer = null, sides = null, round = 0, harmony = null, melody = null, lastFrame = 0;
kara.onHarmony((h) => { harmony = h; });
kara.onMelody((m) => { if (m.round === round || !m.whole) melody = m.notes.length ? m : null; if (m.whole) recount(m); });
function newScorer(s) {
  if (s.round === round) return;
  round = s.round;
  scorer = s.now ? createScorer() : null;
  sides = s.now && s.duel?.kind === 'chung' ? [createScorer({ share: 0.5 }), createScorer({ share: 0.5 })] : null;
}
// ---------- Bản thu tạm để chấm bù ----------
// Bài karaoke mà bản đối chứng chưa về: thu giọng từ giây đầu, dù có bật Thu âm hay không. Bản thu nằm trong bộ nhớ, chấm xong là bỏ.
const tapes = new Map(); // lượt hát → { tape, done }
let tapeNode = null;
const taping = () => { const r = tapes.get(round); return r && !r.done ? r : null; };
function showTapes(s) {
  for (const n of tapes.keys()) if (!s.tapes.includes(n)) tapes.delete(n);
  if (s.now && s.tapes.includes(s.round) && !tapes.has(s.round)) tapes.set(s.round, { tape: createTape(), done: false });
  followTape();
}
function followTape() { tapeNode?.port.postMessage({ hold: !(taping() && status.state === 'playing') }); }
function markTape(s) { taping()?.tape.mark({ at: s.at, time: s.time - (state.options.lag || 0) / 1000, rate: (state.rate || 100) / 100, key: state.key, playing: s.state === 'playing' }); }
async function plugTape() {
  if (!tapeNode) {
    await ctx.audioWorklet.addModule('/ui/tape-worklet.js');
    tapeNode ??= new AudioWorkletNode(ctx, 'tape', { numberOfInputs: 1, numberOfOutputs: 1, channelCountMode: 'max' });
    tapeNode.port.onmessage = ({ data }) => taping()?.tape.add(data.pcm, data.rate, Date.now() - (ctx.currentTime - data.at) * 1000);
    tapeNode.connect(ctx.destination); // đầu ra luôn im lặng, nối vào để bộ thu được chạy
  }
  source.connect(tapeNode);
  followTape();
}
// Bản đối chứng đã đủ cả bài: đo lại từ đầu theo bản thu tạm rồi báo điểm. Lượt đã hát xong thì chỉ báo điểm mới.
async function recount(m) {
  const r = tapes.get(m.round), one = createScorer(), both = m.round === round && sides ? [createScorer({ share: 0.5 }), createScorer({ share: 0.5 })] : null, began = performance.now(); let count = 0;
  if (r) {
    count = await r.tape.read((f) => { one.push(f); if (both && state.duel?.plan) { const who = sideAt(f.t - 0.15); both.forEach((x, i) => { if (who === i || who === 2) x.push(f); }); } }).catch(() => 0);
    r.done = true; followTape();
    kara.saveResult('tape', { seconds: +r.tape.seconds().toFixed(1), frames: count, ms: Math.round(performance.now() - began) });
  }
  if (m.round === round) { if (count) { scorer = one; if (both) sides = both; } return tell(true); } // không thu được gì thì giữ nguyên phần đã chấm trực tiếp
  const x = one.summary(null, r?.tape.end() || 0, m.notes, m.level, m.loose), score = toScore(x.raw, m.level);
  kara.sendScore({ round: m.round, whole: true, score, enough: x.enough, leak: x.leak, right: x.right, total: x.total });
}
// Mỗi bên phải hát bao nhiêu phần của bài, tính theo các lượt đã chia.
function shareSides() {
  const plan = state?.duel?.plan, end = status.duration; if (!sides || !plan || !end) return;
  const long = [0, 0, 0]; plan.forEach(([t, who], i) => { long[who] += Math.max(0, (plan[i + 1]?.[0] ?? end) - t); });
  sides.forEach((x, i) => x.setShare((long[i] + long[2]) / end));
}
const sideAt = (t) => { let who = 0; for (const [from, side] of state?.duel?.plan || []) if (t >= from) who = side; return who; };
// whole: vừa chấm lại xong từ bản thu tạm, phải báo ngay dù bài đã hết.
function tell(whole = false) {
  shareSides();
  const guide = melody?.round === round ? melody : null, asked = [harmony?.round === round ? harmony.harmony : null, status.time, guide?.notes || null, state?.options?.level, !!guide?.loose];
  const on = scorer && state?.now && state.options.scoring && status.state !== 'idle', r = on && scorer.summary(...asked);
  const both = r && sides && state.duel ? sides.map((x) => { const y = x.summary(...asked); return { enough: y.enough, score: toScore(y.raw, state.options.level) }; }) : null;
  const open = !!state?.options?.liveScore; // chưa bật hiện điểm trực tiếp thì chỉ báo là đang chấm
  const score = r && r.enough && !r.leak ? toScore(r.raw, state.options.level) : null;
  if (r && (whole || status.state === 'playing')) kara.sendScore({ round, whole, score: score ?? 0, parts: r.parts, comment: comment(r.parts, score, tr), enough: r.enough, leak: r.leak, sung: r.sung, right: r.right, total: r.total, sides: both });
  if (state?.duel) showDuel(state);
  if (both) [...$('duelNow').querySelectorAll('.versus strong')].forEach((box, i) => { box.textContent = both[i].enough && open ? both[i].score : '–'; });
  $('nowScore').hidden = score === null || !open;
  $('nowScore').textContent = tr`Điểm ${score}`;
  $('liveNote').textContent = !state?.options.scoring ? tr('Đang tắt chấm điểm.') : !analyser ? tr('Chưa có micro nên chưa chấm được. Xem thẻ Cài đặt.') : !on ? tr('Điểm hiện ở đây khi có người hát.')
    : r.leak ? tr('Micro đang nghe thấy cả nhạc nên điểm chưa đúng. Hãy để micro xa loa hơn, hoặc đặt cho mixer, soundcard chỉ gửi tiếng micro vào máy tính.')
      : score === null ? tr('Đang nghe. Hát khoảng 10 giây là có điểm.') : !open ? tr('Đang chấm. Hết bài là hiện điểm.') : tr`Đang ${score} điểm.${r.parts.note !== null ? tr` Đúng ${r.right}/${r.total} nốt.` : r.parts.tune === null ? tr(' Chưa so được với nhạc nên chỉ chấm kỹ thuật hát.') : ''}`;
  $('liveParts').replaceChildren(...(score === null || !open ? [] : Object.entries(PARTS).filter(([k]) => r.parts[k] !== null).map(([k, name]) => el('div', {}, el('span', { textContent: tr(name) }), el('meter', { min: 0, max: 1, value: r.parts[k] })))));
}
setInterval(tell, 500, false);

// Khi chiếu ra màn hình ngoài, khung hình ở đây phát lại đúng những gì đang chiếu.
// Chép hình từ màn hình to làm card đồ họa nặng thêm nhiều. Máy đuối sức (light khác 0) thì khung này tự phát file của bài, không tiếng, chạy theo giờ của màn chiếu.
let mirrorTurn = 0, mirroring = '', mirrorSize = { maxWidth: 1280, maxHeight: 720, maxFrameRate: 30 }, copying = null, copyTimer = null;
function showMirror(on, light = 0) {
  const want = !on ? '' : light ? `bài ${light}` : 'chép', was = mirroring;
  if (want === was) return;
  mirroring = want;
  const mine = ++mirrorTurn, video = $('mirror');
  for (const t of video.srcObject?.getTracks() || []) t.stop();
  clearInterval(copyTimer); copying?.stop(); copying = null;
  video.srcObject = null; video.removeAttribute('src'); video.playbackRate = 1;
  video.hidden = true;
  $('away').hidden = !on || !!was;
  if (on && was) setTimeout(() => { if (mine === mirrorTurn && video.hidden) $('away').hidden = false; }, 1500); // đang đổi cách thì khoan hiện dòng chữ
  const seen = () => { video.hidden = false; $('away').hidden = true; };
  const start = async (tries) => {
    if (mine !== mirrorTurn) return;
    let stream;
    try {
      const { id } = await kara.mirrorSource();
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: id, ...mirrorSize } } });
    } catch { if (tries) setTimeout(start, 1000, tries - 1); return; } // không lấy được hình thì còn dòng chữ báo đang chiếu
    if (mine !== mirrorTurn) { for (const t of stream.getTracks()) t.stop(); return; }
    stream.getVideoTracks()[0].onended = () => setTimeout(start, 500, 3);
    video.srcObject = stream;
    seen();
  };
  const copy = async () => {
    const { item } = await kara.mirrorSource(true);
    if (mine !== mirrorTurn || !item) return;
    video.muted = true;
    if (item.live) copying = playDash(video, item.live, () => {}); else video.src = item.url;
    const follow = () => {
      if (!video.readyState) return;
      if (!video.videoWidth) { clearInterval(copyTimer); copying?.stop(); copying = null; video.removeAttribute('src'); return start(3); } // bài chỉ có tiếng thì không có hình để phát, chép màn chiếu như thường
      const rate = (state?.rate || 100) / 100, on = status.state === 'playing', goal = status.time + (on ? ((performance.now() - statusAt) / 1000) * rate : 0), off = goal - video.currentTime;
      if (Math.abs(off) > 0.5 && !video.seeking) video.currentTime = Math.max(0, goal);
      video.playbackRate = on ? rate * (1 + Math.max(-0.08, Math.min(0.08, off * 0.4))) : rate;
      if (on && video.paused) video.play().catch(() => {}); else if (!on && !video.paused) video.pause();
      if (video.hidden && video.readyState > 1 && Math.abs(off) < 1) seen();
    };
    copyTimer = setInterval(follow, 250);
  };
  if (light) copy().catch(() => {}); else if (on) start(3);
}

// ---------- Thi hát ----------
let duelKind = 'bai', duelRounds = 1;
$('duelKind').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; duelKind = b.dataset.kind; for (const x of $('duelKind').children) x.setAttribute('aria-pressed', x === b); $('duelRoundsBox').hidden = duelKind === 'chung'; $('labelA').textContent = duelKind === 'chung' ? tr('Bên hát lời nam') : tr('Bên thứ nhất'); $('labelB').textContent = duelKind === 'chung' ? tr('Bên hát lời nữ') : tr('Bên thứ hai'); };
$('duelRounds').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; duelRounds = +b.dataset.n; for (const x of $('duelRounds').children) x.setAttribute('aria-pressed', x === b); };
$('duelForm').onsubmit = async (e) => {
  e.preventDefault();
  const r = await kara.duel({ names: [$('duelA').value, $('duelB').value], kind: duelKind, rounds: duelRounds });
  $('duelNote').textContent = r.error || '';
};
$('duelStop').onclick = () => kara.duel({ stop: true });
$('duelSwap').onclick = () => kara.duel({ swap: true });
const HOW = { mau: () => tr('Bài song ca, chia lời theo màu chữ trên hình.'), songca: (d) => tr`Chia lời theo bản song ca "${d.from}".`, cau: () => tr('Bài một giọng, hai bên thay nhau từng câu.'), doan: () => tr('Hai bên thay nhau từng đoạn.') };
// Đang tới lượt bên nào. Thi chung một bài thì tùy bài đang ở giây nào, chưa hát thì chưa có lượt.
const turnOf = (d) => (d.kind === 'bai' ? d.side : d.singing && d.plan ? sideAt(status.time) : null);
function showDuel(s) {
  const d = s.duel;
  $('duelForm').hidden = !!d; $('duelNow').hidden = !d;
  if (!d) return;
  [...$('duelNow').querySelectorAll('.versus > div')].forEach((box, i) => {
    box.classList.toggle('on', turnOf(d) === i || turnOf(d) === 2);
    box.querySelector('b').textContent = d.names[i];
    box.querySelector('strong').textContent = d.scores[i] ?? '–';
    box.querySelector('span').textContent = [d.kind === 'bai' && tr`${d.sung[i]}/${d.rounds} bài`, tr`${d.votes[i]} phiếu`].filter(Boolean).join(' · ');
  });
  $('planBox').hidden = d.kind !== 'chung' || !d.singing;
  $('planNote').textContent = [tr('Đang xem lời nam, lời nữ theo màu chữ'), tr('Đang tìm bản song ca của bài này')].includes(s.now?.guide) ? tr`${s.now.guide}. Trong lúc chờ, hai bên thay nhau từng đoạn.` : HOW[d.how]?.(d) || '';
  const who = d.kind === 'chung' && [null, 2].includes(turnOf(d)) ? tr`${d.names[0]} và ${d.names[1]}` : d.names[turnOf(d)];
  $('duelTurn').textContent = d.singing ? tr`${who} đang hát.` : s.now && status.state !== 'idle' ? tr`Tính từ bài tiếp theo. Muốn tính luôn bài đang phát thì bấm Hát lại.` : s.queue.length || s.now ? tr`Tới lượt ${who}.` : tr`Tới lượt ${who}. Chọn một bài để bắt đầu.`;
}

// ---------- Giới thiệu ----------
const CREDITS = [['electron', 'Electron', tr('khung chạy phần mềm'), 'MIT'], ['ytdlp', 'yt-dlp', tr('tìm và tải video'), 'Unlicense, GPL 3'], ['ffmpeg', 'FFmpeg', tr('ghép và chuyển đổi video'), 'GPL'], ['uvr', 'Ultimate Vocal Remover', tr('mô hình tách giọng ca sĩ'), 'MIT'], ['nghe', 'Zipformer, k2-fsa', tr('nhận giọng nói tiếng Việt và tiếng Anh'), 'Apache 2.0'], ['onnx', 'ONNX Runtime', tr('chạy mô hình tách giọng và nhận giọng nói'), 'MIT'], ['stretch', 'Signalsmith Stretch', tr('đổi tông'), 'MIT'], ['qr', 'qrcode-generator', tr('vẽ mã QR'), 'MIT'], ['lucide', 'Lucide', tr('hình trên các nút'), 'ISC'], ['font', 'Be Vietnam Pro', tr('phông chữ'), 'OFL 1.1'], ['sound', 'Freesound', tr('tiếng vỗ tay, hò reo'), 'CC0'], ['drum', 'Tom Mai, Wikimedia Commons', tr('hình trống đồng Đông Sơn'), 'CC0']];
$('credits').append(...CREDITS.map(([page, name, use, terms]) => { const b = el('button', { className: 'link', textContent: name }); b.dataset.page = page; return el('li', {}, b, el('span', { textContent: use }), el('i', { textContent: terms })); }));
function showAbout(a) {
  if ($('version').textContent) return;
  $('version').textContent = tr`Phiên bản ${a.version}`; $('author').textContent = a.author; $('account').textContent = `@${a.account}`;
  $('license').textContent = a.license; $('license').disabled = !a.terms; $('repo').textContent = `github.com/${a.repo}`.replace(/\//g, '/\u200b');
}
document.addEventListener('click', async (e) => { const b = e.target.closest('[data-page]'); if (!b) return; const r = await kara.openPage(b.dataset.page); if (r.error) $('aboutNote').textContent = r.error; });
$('licenses').onclick = async () => { const r = await kara.licenses(); if (r.error) $('aboutNote').textContent = r.error; };
$('copyDetails').onclick = async () => { const r = await kara.copyDetails(); $('aboutNote').textContent = r.error || tr('Đã chép phiên bản phần mềm và cấu hình máy. Dán vào phần báo lỗi để tác giả dễ tìm nguyên nhân.'); };
$('latest').onclick = async () => {
  $('latest').disabled = true; $('aboutNote').textContent = tr('Đang hỏi GitHub...');
  const r = await kara.latest();
  $('latest').disabled = false;
  if (r.error || !r.newer) $('aboutNote').textContent = r.error || (r.version ? tr('Bạn đang dùng bản mới nhất.') : tr('Chưa có bản nào được đăng trên GitHub.'));
};
$('slowOpen').onclick = () => kara.displaySettings();
$('autoExtend').onchange = (e) => kara.options({ autoExtend: e.target.checked });
$('autoUpdate').onchange = (e) => kara.options({ autoUpdate: e.target.checked });
$('updateNow').onclick = async () => { const r = await kara.updateNow(); $('aboutNote').textContent = r.error || tr('Phần mềm sẽ tắt để cài bản mới, rồi tự mở lại sau khoảng nửa phút.'); };
// Chỉ viết lại dòng báo khi bước cập nhật đổi, để không xóa mất câu trả lời của các nút khác.
let updateSeen = '';
function showUpdate({ step, version, percent }, auto) {
  $('updateNow').hidden = step !== 'ready'; $('getNew').hidden = step !== 'page';
  const fresh = ['ready', 'page'].includes(step), tab = $('tab-about'); tab.classList.toggle('fresh', fresh); tab.title = fresh ? tr`Đã có bản ${version}` : '';
  const text = { load: tr`Đang tải bản ${version}: ${percent}%`, ready: tr`Đã tải xong bản ${version}. ${auto ? tr('Phần mềm tự cài khi bạn đóng, hoặc bấm') : tr('Bấm')} "Cập nhật ngay" để cài rồi mở lại luôn.`, page: tr`Đã có bản ${version}. Tải về rồi cài đè lên bản này, bài và điểm vẫn còn.` }[step] || '';
  if (text !== updateSeen) { updateSeen = text; $('aboutNote').textContent = text; }
}

// ---------- Thu âm ----------
const recorder = createRecorder({ onError: (e) => { $('recordNote').textContent = tr`Chưa thu được. ${e.message}`; } });
const recordings = createRecordings($('recordings'), { drawQr, busy: () => status.state === 'playing' });
$('recordOn').onchange = (e) => kara.options({ record: e.target.checked });
function followRecorder() { if (state) recorder.follow(state.options.record && state.now && status.state !== 'idle' ? state.round : 0, status.state === 'playing'); }
function showRecordings(s) {
  $('recordOn').checked = s.options.record;
  $('recordEmpty').hidden = s.recordings.length > 0;
  if (!s.options.record) $('recordNote').textContent = tr('Khi bật, màn hình chiếu có chữ "Đang thu" để mọi người biết. Khi tắt, giọng hát chỉ được ghi tạm để chấm điểm, chấm xong là xóa.');
  else if (recorder.active()) $('recordNote').textContent = tr('Đang thu bài này. Hát xong, bản thu hiện ở dưới.');
  else if (!s.now) $('recordNote').textContent = tr('Sẽ thu từ bài tiếp theo.');
  recordings.show(s.recordings, s.options.mix);
}

let nowKey = '';
function showState(s) {
  state = s;
  if (s.hearing !== null && !$('talking').hidden && !talk) talking(loading(s.hearing));
  const extend = s.mode === 'extend', full = !!s.now?.full;
  $('single').setAttribute('aria-pressed', !extend);
  $('extend').setAttribute('aria-pressed', extend);
  showMirror(extend, s.light);
  $('nowTitle').textContent = s.now ? s.now.title : tr('Chưa có bài hát');
  const by = JSON.stringify([s.now?.qid, s.now?.who]);
  if (by !== nowKey) { nowKey = by; $('nowBy').replaceChildren(...(s.now ? [whoButton(s.now, () => askWho(state.now))] : [])); }
  $('nowStar').hidden = !s.now?.key;
  star($('nowStar'), s.now?.favorite);
  $('download').hidden = !s.download;
  $('direct').hidden = !s.download?.kind && !!s.now?.url; // bài từ trang khác không phát được bằng YouTube
  $('direct').textContent = { split: tr('Hát luôn, không tách'), score: tr('Xem điểm luôn') }[s.download?.kind] || tr('Phát ngay bằng YouTube');
  if (s.download) {
    $('downloadText').textContent = s.download.label + (s.download.percent === null ? '' : ` ${s.download.percent}%`);
    if (s.download.percent === null) $('downloadBar').removeAttribute('value'); else $('downloadBar').value = s.download.percent;
  }
  $('message').textContent = s.message || '';
  $('key').textContent = s.key > 0 ? `+${s.key}` : s.key;
  if (document.activeElement !== $('volume')) $('volume').value = s.volume;
  for (const id of ['toggle', 'restart', 'seek']) $(id).disabled = !s.now;
  $('skip').disabled = !s.now && !s.queue.length;
  $('keyDown').disabled = !full || s.key <= -6;
  $('keyUp').disabled = !full || s.key >= 6;
  $('rate').textContent = `${s.rate}%`;
  $('slower').disabled = !full || s.rate <= 80;
  $('faster').disabled = !full || s.rate >= 120;
  for (const b of $('tone').children) b.disabled = !full;
  for (const b of document.querySelectorAll(DRAWN)) b.disabled = !s.visual;
  // Nút giọng ca sĩ chỉ bấm được với bài có thể có ca sĩ hát.
  const waiting = full && s.now?.noVoice && s.voice === null, level = s.voice ?? (waiting ? s.voiceWish : 1);
  const noSinger = !full || !(s.now.singer || s.now.noVoice);
  $('voiceBox').title = noSinger ? tr('Chỉ dùng được khi đang phát bài có ca sĩ hát') : '';
  for (const b of $('voice').children) { b.disabled = noSinger; b.setAttribute('aria-pressed', !noSinger && +b.dataset.voice === level); }
  $('guideNote').textContent = s.now?.guide ? `${s.now.guide}.` : '';
  $('voiceNote').textContent = !waiting || s.download ? '' : s.setup || (s.now.split ? tr`Đang tách giọng ca sĩ ${s.now.split}%` : tr('Đang chuẩn bị tách giọng ca sĩ'));
  newScorer(s);
  showTapes(s);
  showScores(s);
  showQueue(s.queue);
  showLists();
  if (kind?.startsWith('list:')) showOneList();
  if (kind === 'folder') showFolder();
  showDuel(s);
  showRecordings(s);
  followRecorder();
  if (kind === 'home' && s.now && s.round !== homeRound && !$('home').matches(':hover')) { homeRound = s.round; showRecent(); showAdvice(); } // đang rê chuột trong trang thì khoan đổi, kẻo bấm nhầm bài
  showPhone(s.phone);
  showShelf(s);
  showStore(s.store);
  showAbout(s.about);
  showUpdate(s.update, s.options.autoUpdate);
  showQuick();
  const many = s.displays.length > 1;
  $('targetBox').hidden = !many;
  fill($('target'), s.displays.map((d) => [`${d.label || tr('Màn hình laptop')} ${d.width}×${d.height}`, d.id, d.id === s.stageTarget]));
  // TV 4K cắm qua dây hoặc đầu chuyển đời cũ thường chỉ chạy 30 Hz, khi đó hình nào cũng kém mượt.
  const shown = s.displays.find((d) => d.id === s.stageTarget), slow = !!shown && shown.hz > 0 && shown.hz < 45;
  $('slowBox').hidden = !slow;
  if (slow) $('slowNote').textContent = tr`${shown.label || tr('Màn hình ngoài')} đang chạy ở ${shown.hz} Hz nên hình chuyển động kém mượt. Hãy chọn 60 Hz trong cài đặt Windows. Không có 60 Hz thì hạ độ phân giải xuống 1920×1080, hoặc thay dây HDMI hay đầu chuyển đời mới hơn.`;
  $('extend').title = many ? '' : tr('Chưa thấy màn hình ngoài. Nút này sẽ mở một cửa sổ rời để thử.');
}

kara.onState(showState);
kara.onStatus((s) => {
  status = { ...status, ...s };
  statusAt = performance.now() - (s.at ? Math.max(0, Math.min(3000, Date.now() - s.at)) : 0); // máy bận thì tin tới muộn
  followRecorder(); followTape();
  if (s.at) markTape(s);
  if (status.state === 'playing') recordings.stop();
  const running = ['playing', 'buffering'].includes(status.state);
  $('toggle').lastElementChild.textContent = running ? tr('Dừng') : tr('Phát'); setIcon($('toggle'), running ? 'pause' : 'play');
  $('time').textContent = fmt(status.time); $('total').textContent = fmt(status.duration);
  if (!seeking) { const p = status.duration ? status.time / status.duration : 0; $('seek').value = p * 1000; $('seek').style.setProperty('--p', `${p * 100}%`); }
});
kara.getState().then((s) => { showState(s); sendRect(); openList('home'); });

// ---------- Tiếng ra và micro ----------
const LOOP = /stereo mix|wave out|what u hear|cable output|voicemeeter/i; // đường thu lại chính tiếng loa của máy, không phải micro
const INSIDE = /realtek|array|internal|built-?in|intel|conexant|synaptics|cirrus|webcam|camera|\bcam\b/i; // micro gắn sẵn trong máy: có micro cắm ngoài thì ưu tiên micro ngoài
const store = { get: () => localStorage.getItem('mic'), set: (v) => localStorage.setItem('mic', v) };
const clean = (label) => label.replace(/^(Default|Communications|Mặc định|Liên lạc) - /, '');
let ctx, source, analyser, stream, buf, frames = 0, gate = -50, history = [], recording = null;

let outs = [], outNow = '';
// Chọn loa ngay trong phần mềm: cắm dây HDMI thì Windows hay chuyển tiếng sang TV, chọn sẵn ở đây thì tiếng ở yên.
function showSpeakers() {
  const want = state.options.speaker, here = !want || outs.includes(want);
  fill($('speaker'), [[tr`Theo Windows${outNow ? tr` (đang là ${outNow})` : ''}`, '', !want], ...outs.map((o) => [o, o, o === want]), ...(here ? [] : [[tr`${want} (chưa cắm)`, want, true]])]);
  $('outputNote').textContent = !here ? tr`Chưa thấy ${want} nên tạm dùng loa của Windows. Cắm lại là tiếng tự về.` : want ? tr('Tiếng luôn ra loa này, kể cả khi cắm thêm TV.') : outs.length > 1 ? tr('Chọn sẵn một loa thì tiếng luôn ra loa đó, kể cả khi cắm thêm TV. Cắm dàn âm thanh vào là nó hiện trong danh sách này.') : '';
}
async function refreshDevices() {
  const all = await navigator.mediaDevices.enumerateDevices();
  const out = all.find((d) => d.kind === 'audiooutput' && d.deviceId === 'default') || all.find((d) => d.kind === 'audiooutput');
  const label = out ? clean(out.label) : tr('không có');
  outs = [...new Set(all.filter((d) => d.kind === 'audiooutput' && !['default', 'communications'].includes(d.deviceId) && d.label).map((d) => clean(d.label)))]; outNow = label;
  if (state) showSpeakers();
  kara.saveResult('audioOutput', { label });

  const mics = all.filter((d) => d.kind === 'audioinput' && !['default', 'communications'].includes(d.deviceId));
  const wanted = mics.find((d) => d.deviceId === store.get()) || mics.find((d) => !LOOP.test(d.label) && !INSIDE.test(d.label)) || mics.find((d) => !LOOP.test(d.label));
  $('mic').replaceChildren(...mics.map((d) => new Option(d.label || tr('Micro'), d.deviceId, false, d === wanted)));
  return wanted;
}

async function startMic(deviceId) {
  stream?.getTracks().forEach((t) => t.stop());
  source?.disconnect();
  // Tắt mọi xử lý của Windows và trình duyệt để đo đúng giọng hát.
  const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  if (deviceId) audio.deviceId = { exact: deviceId };
  stream = await navigator.mediaDevices.getUserMedia({ audio });
  ctx ??= new AudioContext({ latencyHint: 'interactive' });
  await ctx.resume();
  source = ctx.createMediaStreamSource(stream);
  analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  plugTape().catch(() => {}); // không thu tạm được thì vẫn chấm trực tiếp
  buf = new Float32Array(analyser.fftSize);
  recorder.plugMic(stream);
}

const NO_MIC = tr('Chưa thấy micro. Cắm micro, soundcard hoặc dàn karaoke vào máy là phần mềm tự nhận.');
async function setupAudio() {
  try {
    await startMic();
    const wanted = await refreshDevices();
    if (wanted) { await startMic(wanted.deviceId); if ($('guide').textContent === NO_MIC) $('guide').textContent = ''; return; }
    stream.getTracks().forEach((t) => t.stop());
    analyser = null; recorder.plugMic(null);
    $('guide').textContent = NO_MIC;
  } catch (e) {
    analyser = null;
    $('guide').textContent = e.name === 'NotAllowedError'
      ? tr('Windows đang chặn micro. Vào Cài đặt > Quyền riêng tư > Micro và cho phép ứng dụng máy tính dùng micro.')
      : tr('Không mở được micro. Kiểm tra dây cắm rồi mở lại phần mềm.');
    await refreshDevices().catch(() => {});
  }
}
$('mic').onchange = async (e) => {
  store.set(e.target.value);
  try { await startMic(e.target.value); $('guide').textContent = ''; } catch { $('guide').textContent = tr('Không mở được micro này.'); }
};
navigator.mediaDevices.addEventListener('devicechange', setupAudio);

setInterval(() => {
  if (!analyser) return;
  frames++;
  analyser.getFloatTimeDomainData(buf);
  const db = rmsDb(buf);
  const p = db > -65 ? detectPitch(buf, ctx.sampleRate) : null;
  const frame = { db, midi: p ? hzToMidi(p.hz) : null }, at = performance.now(), dt = Math.min(0.2, (at - lastFrame) / 1000);
  lastFrame = at;
  const t = status.time + ((at - statusAt) / 1000) * ((state?.rate || 100) / 100) - (state?.options.lag || 0) / 1000; // chỗ của bài mà người hát đang nghe thấy
  if (scorer && status.state === 'playing') { scorer.push({ ...frame, dt, t, key: state.key }); if (sides && state.duel?.plan) { const who = sideAt(t - 0.15); sides.forEach((x, i) => { if (who === i || who === 2) x.push({ ...frame, dt, t, key: state.key }); }); } }
  if (melody && status.state === 'playing') kara.sing({ t, midi: frame.midi !== null && db > Math.max(gate, -55) ? frame.midi - state.key : null });
  recording?.push(frame);
  history.push(db > gate ? frame.midi : null);
  if (history.length > 250) history.shift();
  $('micLevel').style.width = `${Math.max(0, Math.min(100, ((db + 70) / 65) * 100))}%`;
  const sung = p && db > gate;
  $('note').textContent = sung ? noteName(frame.midi, tr) : db > gate ? tr('Chưa rõ nốt') : tr('Chưa có tiếng');
  $('hz').textContent = sung ? `${Math.round(p.hz)} Hz` : `${Math.round(db)} dB`;
  draw();
}, 40);

function draw() {
  const c = $('graph'), g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  const y = (m) => c.height - ((m - 40) / 44) * c.height;
  const css = getComputedStyle(document.documentElement);
  g.strokeStyle = css.getPropertyValue('--track');
  g.lineWidth = 1;
  for (let m = 48; m < 84; m += 12) { g.beginPath(); g.moveTo(0, y(m)); g.lineTo(c.width, y(m)); g.stroke(); }
  g.strokeStyle = css.getPropertyValue('--gold');
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.beginPath();
  let prev = null;
  history.forEach((m, i) => {
    const x = (i / 250) * c.width;
    if (m === null) { prev = null; return; }
    if (prev !== null && Math.abs(m - prev) < 3) g.lineTo(x, y(m)); else { g.moveTo(x, y(m)); g.lineTo(x + 1, y(m)); }
    prev = m;
  });
  g.stroke();
}

// ---------- Đo thử có hướng dẫn ----------
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function countdown(text, seconds) {
  for (let s = seconds; s > 0; s--) { $('guide').textContent = tr`${text} Còn ${s} giây.`; await wait(1000); }
}
async function measure({ quietSeconds = 5, singSeconds = 8 } = {}) {
  if (!analyser) return;
  $('measure').disabled = true;
  recording = [];
  await countdown(tr('Giữ im lặng, cứ để nhạc chạy.'), quietSeconds);
  const quiet = summarize(recording, -200);
  gate = Math.min(-20, Math.max(-60, quiet.meanDb + 8));
  recording = [];
  await countdown(tr('Hát hoặc ngân "A" thật dài vào micro.'), singSeconds);
  const sing = summarize(recording, gate);
  recording = null;
  const above = sing.loudRatio > 0.3 && sing.voicedRatio > 0.5;
  const result = {
    ok: above, device: $('mic').selectedOptions[0]?.text, sampleRate: ctx.sampleRate, musicState: status.state,
    quietDb: +quiet.meanDb.toFixed(1), gateDb: +gate.toFixed(1), singDb: +sing.meanDb.toFixed(1),
    loudRatio: +sing.loudRatio.toFixed(2), voicedRatio: +sing.voicedRatio.toFixed(2),
    longestNoteSeconds: +(sing.longestNoteFrames * 0.04).toFixed(1),
    longestNoteHz: sing.longestNoteMidi ? Math.round(440 * 2 ** ((sing.longestNoteMidi - 69) / 12)) : null,
    longestNoteCents: sing.longestNoteCents ? Math.round(sing.longestNoteCents) : null,
  };
  kara.saveResult('mic', result);
  $('guide').textContent = above
    ? tr`Đo được. Nốt ngân dài nhất ${result.longestNoteSeconds} giây, quanh ${noteName(sing.longestNoteMidi, tr)}.`
    : sing.loudRatio <= 0.3
      ? tr('Tiếng hát chưa lớn hơn nhạc nền. Hãy để micro xa loa hơn hoặc giảm nhạc trong đường micro, rồi đo lại.')
      : tr('Có tiếng nhưng chưa đo được cao độ. Hãy ngân một nốt dài và đo lại.');
  $('measure').disabled = false;
}
$('measure').onclick = () => measure();
window.__test = { tapes, recorder, sideAt, sides: () => sides, mirror: (on, size) => { if (size) mirrorSize = size; showMirror(false); showMirror(on); }, mirroring: () => mirroring, melody: () => (melody?.round === round ? melody.notes : null), measure, startMic, scorer: () => scorer, harmony: () => (harmony?.round === round ? harmony.harmony : null), frames: () => frames }; // dùng cho tự kiểm tra

setupAudio();
