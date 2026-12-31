import { tr, views, lang } from './lang.js';
import { dress, icon, setIcon } from './icons.js';
import { createEnding } from './ending.js';
import { onTap } from './tap.js';
import { createSingers, whoButton } from './singers.js';
const $ = (id) => document.getElementById(id);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const store = { get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* chế độ riêng tư */ } } };

dress();

// Mã phiên nằm sau dấu # nên không bị gửi đi khi mở trang.
// Vừa bấm micro ở trang http thì sang trang https và mang theo tên, mã máy: #mã&noi=...
const [given, moved = ''] = location.hash.slice(1).split('&noi=');
if (moved) { try { for (const [k, v] of Object.entries(JSON.parse(decodeURIComponent(moved)))) store.set(k, String(v)); } catch { /* thiếu thì hỏi lại tên */ } history.replaceState(null, '', `/#${given}`); }
if (given) { if (given !== store.get('ma') && !moved) store.set('cung', ''); store.set('ma', given); } // mã mới là buổi hát mới, người hát cùng lần trước không còn đúng
const code = given || store.get('ma');
let state = null;
// Mỗi điện thoại có một mã riêng: để chỉ bỏ được một phiếu, và khách chỉ bỏ được bài do mình chọn.
let who = store.get('may'), voted = null;
if (!who) { who = Math.random().toString(36).slice(2, 14); store.set('may', who); }

async function call(path, body) {
  let r;
  try { r = await fetch('/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kara': code, 'X-May': who, ...(store.get('chu') && { 'X-Chu': store.get('chu') }) }, body: JSON.stringify(body) }); } catch { throw new Error(tr('Mất kết nối với máy tính.')); }
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}
const problem = (text) => { $('problem').hidden = !text; $('problem').textContent = text || ''; };
const act = async (name, args) => { try { const r = await call('act', { ...args, name }); problem(''); return r; } catch (e) { problem(e.message); return false; } };

const TABS = ['find', 'queue', 'control', 'cheer'];
for (const id of TABS) $('tab-' + id).onclick = () => { for (const t of TABS) { $('view-' + t).hidden = t !== id; if (t === id) $('tab-' + t).setAttribute('aria-current', 'page'); else $('tab-' + t).removeAttribute('aria-current'); } scrollTo(0, 0); };

// Tên chỉ hỏi một lần, sau đó thu lại thành một dòng. Hát hai người thì ghi thêm tên người hát cùng, các bài chọn từ lúc đó mang cả hai tên.
function showName(edit) {
  const ten = store.get('ten'), cung = store.get('cung'), change = (id) => () => { showName(true); $(id).focus(); };
  $('nameBox').hidden = !!ten && !edit; $('hello').hidden = !$('nameBox').hidden;
  $('hello').replaceChildren(el('span', { textContent: cung ? tr`Chọn bài cho ${ten} và ${cung}` : tr`Chọn bài với tên ${ten}` }), el('button', { textContent: tr('Đổi tên'), onclick: change('name') }),
    cung ? el('button', { textContent: tr('Hát một mình'), onclick: () => { store.set('cung', $('mate').value = ''); showName(); } }) : el('button', { textContent: tr('Thêm người hát cùng'), onclick: change('mate') }));
}
for (const [id, key] of [['name', 'ten'], ['mate', 'cung']]) {
  $(id).value = store.get(key);
  $(id).oninput = (e) => store.set(key, e.target.value.trim());
  $(id).onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
}
// Đợi một chút rồi mới thu lại, để trang không xê dịch đúng lúc ngón tay đang bấm vào một bài.
$('nameBox').addEventListener('focusout', () => setTimeout(() => { if (!$('nameBox').contains(document.activeElement)) showName(); }, 350));
const forBoth = () => ({ by: $('name').value.trim(), by2: $('mate').value.trim() });
showName();

let asked = 0, list = null, kind = store.get('loai') || 'karaoke'; // list: danh sách đang mở
function showKinds() { for (const b of $('kinds').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.kind ? !list && b.dataset.kind === kind : b.dataset.list === (list?.startsWith('list:') ? 'lists' : list)); }
showKinds();
const star = (b, on) => { setIcon(b, 'star'); b.ariaLabel = on ? tr('Bỏ khỏi yêu thích') : tr('Thêm vào yêu thích'); b.classList.toggle('on', !!on); };
function showSongs(songs, empty) {
  $('note').textContent = songs.length ? '' : empty;
  $('results').className = '';
  $('results').replaceChildren(...songs.map((s) => {
    const pick = s.key ? { key: s.key } : { song: s };
    const mark = el('button', { className: 'star', onclick: async () => { if (await act('favorite', { ...pick, on: !s.favorite })) star(mark, s.favorite = !s.favorite); } });
    star(mark, s.favorite); mark.classList.add('host');
    // Bấm dấu cộng hay chạm vào hình đều là thêm bài.
    const add = async () => {
      if (plus.disabled) return;
      plus.disabled = true;
      const r = await act('add', { ...pick, ...forBoth() });
      if (r) { mine.add(r.qid); store.set('bai', [...mine].slice(-60).join()); queueKey = ''; show(state); setIcon(plus, 'check'); card.classList.add('done'); setTimeout(() => { setIcon(plus, 'plus'); card.classList.remove('done'); plus.disabled = false; }, 1500); } else plus.disabled = false;
    };
    const plus = el('button', { className: 'add primary', ariaLabel: tr`Thêm ${s.title}`, onclick: add });
    setIcon(plus, 'plus');
    const shot = el('div', { className: 'shot' }, el('img', { src: s.id ? `https://i.ytimg.com/vi/${s.id}/hqdefault.jpg` : '', alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', onerror: (e) => { e.target.style.visibility = 'hidden'; } }), ...(s.duration ? [el('span', { textContent: fmt(s.duration) })] : []), el('em', {}, icon('check'), tr('Đã thêm')), mark);
    onTap(shot, add);
    const card = el('li', {}, shot,
      el('div', { className: 'text' }, el('b', { textContent: s.title }), el('span', { textContent: s.times ? tr`Đã hát ${s.times} lần` : [s.channel, s.views ? views(s.views) : ''].filter(Boolean).join(' · ') })), plus);
    return card;
  }));
}
// Hỏi máy tính một danh sách bài. Bỏ kết quả đến muộn khi người dùng đã bấm việc khác.
async function load(path, body, wait, empty) {
  const mine = ++asked;
  closeSuggest(); $('pager').hidden = true;
  $('note').textContent = wait;
  $('results').replaceChildren(); scrollTo(0, 0);
  try { const r = await call(path, body); if (mine !== asked) return; showSongs(r.songs, empty); if (path === 'search') showPager({ q: body.q, page: 0, more: !!r.more }); } catch (err) { if (mine === asked) $('note').textContent = tr`Chưa lấy được. ${err.message}`; }
}
// Kết quả tìm chia thành từng trang, trang sau lấy tiếp từ YouTube khi bấm.
let paging = null;
function showPager(p, note = '') {
  paging = p;
  $('pager').hidden = !(p.page || p.more);
  $('prevPage').disabled = !p.page || p.busy; $('nextPage').disabled = !p.more || p.busy;
  $('pageNote').textContent = note || tr`Trang ${p.page + 1}`;
}
async function turnPage(step) {
  const from = paging, to = from.page + step, mine = ++asked;
  showPager({ ...from, busy: true }, tr`Đang lấy trang ${to + 1}...`);
  try {
    const r = await call('search', { q: from.q, kind, page: to });
    if (mine !== asked) return;
    if (!r.songs.length) return showPager({ ...from, more: false }, tr('Hết kết quả'));
    showSongs(r.songs, ''); scrollTo(0, 0); showPager({ q: from.q, page: r.page, more: r.more });
  } catch (err) { if (mine === asked) showPager(from, tr`Chưa lấy được. ${err.message}`); }
}
$('prevPage').onclick = () => turnPage(-1);
$('nextPage').onclick = () => turnPage(1);
function find(q) {
  q = q.trim();
  if (!q) return;
  $('heard').hidden = true;
  $('query').value = q; $('query').blur();
  list = null; showKinds();
  load('search', { q, kind }, tr('Đang tìm...'), tr('Không thấy bài nào. Thử gõ ngắn hơn hoặc thêm tên ca sĩ.'));
}
// Tìm bằng giọng nói. Trình duyệt chỉ mở micro cho trang https, nên lần đầu bấm thì chuyển sang trang https của máy tính. Khóa do máy tính tự tạo nên điện thoại cảnh báo, phải chỉ trước cho người dùng.
const secureHome = () => `https://${location.hostname}:${state.secure}/`;
const goSecure = () => { const bag = Object.fromEntries(['ten', 'cung', 'may', 'chu', 'bai', 'loai', 'nen'].map((k) => [k, store.get(k)]).filter(([k, v]) => v || k === 'ten' || k === 'cung')); location.href = `${secureHome()}#${code}&noi=${encodeURIComponent(JSON.stringify(bag))}`; };
let talk = null; // { stop } khi đang nghe
$('talk').onclick = async () => {
  if (talk) return talk.stop();
  if (window.isSecureContext && navigator.mediaDevices) return listen();
  if (/Zalo|FBAN|FBAV|Instagram|; wv\)/.test(navigator.userAgent)) return problem(tr('Trang này đang mở trong một ứng dụng khác nên không dùng được micro. Hãy mở bằng Chrome hoặc Safari.'));
  if (window.isSecureContext || !state?.secure) return problem(tr('Máy tính chưa mở được trang có micro. Hãy dùng micro trên bàn phím điện thoại.'));
  problem('');
  // Điện thoại đã cho qua cảnh báo từ trước thì đi thẳng, chưa thì hướng dẫn.
  const known = await fetch(secureHome() + 'logo.svg', { mode: 'no-cors', signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (known) return goSecure();
  $('stepsPhone').textContent = /iPhone|iPad|Macintosh/.test(navigator.userAgent) && !/CriOS/.test(navigator.userAgent) ? tr('Bấm "Hiện chi tiết", rồi "truy cập trang web này", rồi "Truy cập trang web".') : tr('Bấm "Nâng cao", rồi "Tiếp tục truy cập" ở dòng cuối.');
  $('warn').showModal();
};
$('warnGo').onclick = goSecure;
$('warnNo').onclick = () => $('warn').close();
// Ghi vài giây rồi gửi cho máy tính. Nói xong thì tự dừng, hoặc bấm micro lần nữa.
async function listen() {
  asked++; closeSuggest(); $('heard').hidden = true;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { $('note').textContent = e.name === 'NotAllowedError' ? tr('Điện thoại chưa cho trang này dùng micro. Bấm micro lần nữa rồi chọn Cho phép.') : tr('Không mở được micro của điện thoại.'); return; }
  const recorder = new MediaRecorder(stream), parts = [], ctx = new AudioContext(), meter = ctx.createAnalyser(), wave = new Float32Array(meter.fftSize), ended = createEnding(); let timer;
  ctx.createMediaStreamSource(stream).connect(meter); ctx.resume();
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  $('note').textContent = tr('Đang nghe. Nói tên bài hoặc ca sĩ...'); $('talk').classList.add('on'); sendSound(null).catch(() => {});
  await new Promise((done) => {
    talk = { stop: done }; recorder.start();
    let last = performance.now(); const from = last;
    timer = setInterval(() => {
      const now = performance.now(), dt = (now - last) / 1000; last = now;
      if (ctx.state !== 'running') { if (now - from > 8000) done(); return; } // chưa đo được độ to thì nghe đủ 8 giây hoặc tới khi bấm dừng
      meter.getFloatTimeDomainData(wave); let sum = 0; for (const x of wave) sum += x * x;
      if (ended(Math.sqrt(sum / wave.length), dt)) done();
    }, 80);
  });
  clearInterval(timer); talk = null; $('talk').classList.remove('on');
  await new Promise((ok) => { recorder.onstop = ok; recorder.stop(); });
  for (const t of stream.getTracks()) t.stop();
  ctx.close();
  heard(new Blob(parts, { type: recorder.mimeType }));
}
const sendSound = (body) => fetch('/api/hear', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Kara': code }, body });
async function heard(sound) {
  const mine = ++asked;
  $('note').textContent = tr('Đang đổi giọng nói thành chữ...');
  for (;;) {
    let r;
    try {
      const res = await sendSound(sound);
      r = await res.json(); if (!res.ok) throw new Error(r.error);
    } catch (e) { if (mine === asked) $('note').textContent = tr`Chưa nghe được. ${e.message}`; return; }
    if (mine !== asked) return;
    if (r.load === undefined) {
      if (!r.text) { $('note').textContent = tr('Không nghe rõ. Bấm micro rồi nói gần hơn.'); return; }
      find(r.text);
      return doubt(r);
    }
    $('note').textContent = tr`Lần đầu dùng: máy tính đang tải bộ nhận giọng nói (${r.load?.mb ?? 104} MB), ${r.load?.percent ?? 0}%`;
    await new Promise((ok) => setTimeout(ok, 1500));
  }
}
// Nghe nhầm một hai chữ là chuyện thường, nên hỏi YouTube xem câu gần giống mà người ta hay tìm là gì.
async function doubt({ text, other, clear }) {
  const mine = asked, [same, second] = await Promise.all([text, other].map(async (q) => (q ? (await call('suggest', { q }).catch(() => ({}))).list || [] : []))), list = [...new Set([...same.filter((x) => x !== text.toLowerCase()).slice(0, 2), ...(second.length ? second.slice(0, 1) : clear ? [other] : [])])];
  if (mine !== asked || !list.length) return;
  $('heard').hidden = false; $('heard').lastElementChild.replaceChildren(...list.map((x) => el('button', { textContent: x, onclick: () => find(x) })));
}
$('find').onsubmit = (e) => { e.preventDefault(); find($('query').value); };
$('kinds').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.kind) { kind = b.dataset.kind; store.set('loai', kind); const was = list; list = null; showKinds(); if ($('query').value.trim()) find($('query').value); else if (was) { asked++; $('note').textContent = ''; $('results').replaceChildren(); $('pager').hidden = true; } return; }
  list = b.dataset.list; showKinds();
  if (list === 'lists') return showLists();
  load('library', { kind: list, text: '' }, list === 'advice' ? tr('Đang tìm bài hợp với các bài vừa hát...') : '', { saved: tr('Chưa có bài nào đã tải.'), sung: tr('Chưa có bài nào đã hát.'), advice: tr('Chưa có gợi ý. Hát vài bài rồi xem lại nhé.'), folder: tr('Chưa có bài nào trong thư mục nhạc.'), favorite: tr('Chưa có bài yêu thích.') }[list]);
};
// Danh sách riêng: tạo trên máy tính, chọn bài được trên điện thoại.
function showLists() {
  asked++; closeSuggest(); $('pager').hidden = true;
  const all = state?.lists || [];
  $('note').textContent = all.length ? '' : tr('Chưa có danh sách nào. Tạo trên máy tính, ở mục Danh sách.');
  $('results').className = 'lists';
  $('results').replaceChildren(...all.map((l) => el('li', {}, el('button', { onclick: async () => { list = `list:${l.id}`; await load('library', { kind: list, text: '' }, '', tr('Danh sách này chưa có bài nào.')); } }, icon('list-music'), el('b', { textContent: l.name }), el('span', { textContent: tr`${l.count} bài` })),
    el('button', { className: 'add primary', ariaLabel: tr`Thêm cả danh sách ${l.name}`, onclick: async () => { const r = await act('list-sing', { id: l.id, ...forBoth() }); if (r) $('note').textContent = tr`Đã thêm ${r.count} bài.`; } }, icon('plus')))));
  scrollTo(0, 0);
}

// Gợi ý khi đang gõ.
let typing = 0;
function closeSuggest() { typing++; $('suggest').hidden = true; $('under').hidden = $('results').hidden = false; if (paging && !list && $('results').children.length) showPager(paging); }
$('query').oninput = async () => {
  const text = $('query').value.trim(), mine = ++typing;
  if (text.length < 2 || /^https?:/i.test(text)) return closeSuggest();
  await new Promise((r) => setTimeout(r, 150));
  if (mine !== typing) return;
  let hints = [];
  try { hints = (await call('suggest', { q: text })).list; } catch { return; } // không có gợi ý thì vẫn tìm bình thường
  if (mine !== typing) return;
  if (!hints.length) return closeSuggest();
  $('suggest').hidden = false; $('under').hidden = $('results').hidden = $('pager').hidden = true;
  $('suggest').replaceChildren(...hints.map((h) => {
    const words = el('span'), same = h.startsWith(text.toLowerCase()) ? text.length : 0;
    words.append(h.slice(0, same), el('b', { textContent: h.slice(same) }));
    return el('li', { onclick: () => find(h) }, icon('search'), words, el('button', { type: 'button', ariaLabel: tr`Đưa "${h}" lên ô tìm`, onclick: (e) => { e.stopPropagation(); $('query').value = h + ' '; $('query').focus(); $('query').oninput(); } }, icon('arrow-up-left')));
  }));
};

for (const id of ['toggle', 'restart', 'skip']) $(id).onclick = () => act(id);
$('miniToggle').onclick = () => act('toggle');
$('miniSkip').onclick = () => act('skip');
document.addEventListener('click', (e) => { const b = e.target.closest('[data-effect]'); if (b) act('effect', { effect: b.dataset.effect }); });
$('emoji').append(...['❤️', '👏', '🔥', '🎉', '😂', '😍', '🌹', '🍻'].map((emoji) => el('button', { textContent: emoji, onclick: () => act('emoji', { emoji }) })));
$('say').onsubmit = async (e) => {
  e.preventDefault();
  const text = $('words').value.trim();
  if (!text) return;
  try { await call('act', { name: 'say', text, by: $('name').value.trim() }); $('words').value = ''; $('sayNote').textContent = tr('Đã gửi lên màn hình.'); } catch (err) { $('sayNote').textContent = err.message; }
};
$('keyDown').onclick = () => act('key', { value: state.key - 1 });
$('keyUp').onclick = () => act('key', { value: state.key + 1 });
$('slower').onclick = () => act('rate', { value: state.rate - 5 });
$('faster').onclick = () => act('rate', { value: state.rate + 5 });
for (const b of document.querySelectorAll('[data-who]')) b.onclick = () => act('tone', { who: b.dataset.who });
$('greet').onsubmit = async (e) => { e.preventDefault(); if (await act('greet', { text: $('greetText').value })) $('greetText').value = ''; };

// ---------- Chủ phòng và khách ----------
const singers = createSingers({ save: async (q, by, by2) => { try { await call('act', { name: 'singers', qid: q.qid, by, by2 }); return ''; } catch (e) { return e.message; } } });
const mine = new Set(store.get('bai').split(',').filter(Boolean).map(Number)); // các bài do điện thoại này chọn
let host = true, guestMode = null, queueKey = '', boardKey = '', ownKey = '';
async function checkHost() { try { host = (await call('host', {})).host; } catch { return; } if (!host) store.set('chu', ''); showHost(); }
function showHost() {
  $('lock').hidden = host; $('host').hidden = !host;
  for (const e of document.querySelectorAll('form.host')) e.hidden = !host;
  document.body.classList.toggle('guest', !host);
  queueKey = ''; if (state) show(state);
}
$('lock').onsubmit = async (e) => {
  e.preventDefault();
  try { const r = await call('host', { pin: $('pin').value.trim() }); store.set('chu', r.key); $('pin').value = $('lockNote').textContent = ''; host = true; showHost(); } catch (err) { $('lockNote').textContent = err.message; }
};
let volumeTimer = null, touching = false;
$('volume').oninput = (e) => { touching = true; clearTimeout(volumeTimer); const value = +e.target.value; volumeTimer = setTimeout(() => { touching = false; act('volume', { value }); }, 120); };

[...$('vote').children].forEach((b, side) => { b.onclick = async () => { if (await act('vote', { side, who })) { voted = side; show(state); } }; });

// Màu, hình nền và họa tiết theo đúng kiểu đang chọn trên máy tính, nhớ lại để lần sau mở trang là có ngay.
let look = '';
function showLook({ theme, nen }) {
  if (look === `${theme} ${nen}`) return;
  look = `${theme} ${nen}`; store.set('nen', look); Object.assign(document.documentElement.dataset, { theme, nen });
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bar').trim();
}
if (store.get('nen')) { const [theme, nen] = store.get('nen').split(' '); showLook({ theme, nen }); }

function show(s) {
  state = s;
  showLook(s.look);
  if (s.guest !== guestMode) { guestMode = s.guest; checkHost(); }
  document.querySelector('[data-list=folder]').hidden = !s.folder;
  $('mini').hidden = !s.now;
  $('now').textContent = s.now?.title || '';
  $('nowBy').textContent = s.waiting ? (s.waiting === 'split' ? tr('Đang tách lời, vui lòng chờ') : tr('Đang chấm điểm, vui lòng chờ')) : s.opening ? tr('Đang mở bài') : s.now?.who || '';
  $('count').textContent = s.queue.length || '';
  $('empty').hidden = s.queue.length > 0;
  const key = JSON.stringify(s.queue);
  if (key !== queueKey) {
    queueKey = key;
    const own = (q) => host || mine.has(q.qid), loaded = (q) => (q.type === 'file' ? '' : q.ready ? tr('Đã tải') : q.percent !== null ? tr`Đang tải ${q.percent}%` : tr('Chờ tải'));
    $('queue').replaceChildren(...s.queue.map((q, i) => el('li', {}, el('i', { textContent: i + 1 }),
      el('div', {}, el('b', { textContent: q.title }), el('span', {}, own(q) ? whoButton(q, () => singers.open(q, state.names)) : q.who, loaded(q) && `${own(q) || q.who ? ' · ' : ''}${loaded(q)}`)),
      i && host ? el('button', { ariaLabel: tr`Hát trước: ${q.title}`, title: tr('Hát trước'), onclick: () => act('first', { qid: q.qid }) }, icon('arrow-up')) : el('i'),
      own(q) ? el('button', { ariaLabel: tr`Bỏ ${q.title}`, title: tr('Bỏ'), onclick: () => act('remove', { qid: q.qid }) }, icon('x')) : el('i'))));
  }
  $('voteBox').hidden = !s.duel;
  if (!s.duel) voted = null;
  else [...$('vote').children].forEach((b, i) => { b.textContent = `${s.duel.names[i]} (${s.duel.votes[i]})`; b.setAttribute('aria-pressed', voted === i); });
  $('tab-cheer').lastElementChild.textContent = s.duel ? tr('Bình chọn') : tr('Cổ vũ');
  $('toggle').lastElementChild.textContent = $('miniToggle').ariaLabel = s.playing ? tr('Dừng') : tr('Phát');
  for (const id of ['toggle', 'miniToggle']) setIcon($(id), s.playing ? 'pause' : 'play');
  $('toggle').disabled = $('restart').disabled = !s.now;
  $('skip').disabled = !s.now && !s.queue.length;
  $('key').textContent = s.key > 0 ? `+${s.key}` : s.key;
  $('keyDown').disabled = !s.now?.full || s.key <= -6;
  $('keyUp').disabled = !s.now?.full || s.key >= 6;
  $('rate').textContent = `${s.rate}%`;
  $('slower').disabled = !s.now?.full || s.rate <= 80;
  $('faster').disabled = !s.now?.full || s.rate >= 120;
  for (const b of document.querySelectorAll('[data-who]')) b.disabled = !s.now?.full;
  const video = s.visual; // trình phát chính thức của YouTube không cho vẽ đè lên hình
  $('cheerNote').hidden = video;
  for (const b of document.querySelectorAll('#emoji button, #say button, [data-effect=confetti], [data-effect=fireworks], [data-effect=hearts], [data-effect=balloons], #greet button')) b.disabled = !video;
  const own = JSON.stringify(s.sounds), top = JSON.stringify(s.board);
  if (own !== ownKey) { ownKey = own; $('own').replaceChildren(...s.sounds.map((x) => { const b = el('button', { textContent: x.label }); b.dataset.effect = x.name; return b; })); }
  if (top !== boardKey) {
    boardKey = top;
    $('boardBox').hidden = !s.board.length;
    $('board').replaceChildren(...s.board.map((x, i) => el('li', {}, el('b', { textContent: i + 1 }), el('div', {}, el('b', { textContent: x.by || tr('Chưa có tên') }), el('span', { textContent: x.title })), el('strong', { textContent: x.score }))));
  }
  if (!touching) $('volume').value = s.volume;
}

function connect() {
  const events = new EventSource('/api/events?k=' + encodeURIComponent(code));
  events.onmessage = (e) => { const s = JSON.parse(e.data); if (s.lang !== lang) return location.reload(); problem(''); show(s); }; // máy tính vừa đổi ngôn ngữ thì mở lại trang
  events.onerror = async () => {
    // Máy chủ từ chối thì trình duyệt không tự nối lại, nên hỏi rõ lý do.
    if (events.readyState !== EventSource.CLOSED) return problem(tr('Mất kết nối với máy tính. Đang thử nối lại...'));
    problem(tr('Mã đã đổi hoặc không đúng. Hãy quét lại mã QR trên màn hình.'));
  };
}
if (code) { connect(); if (moved && window.isSecureContext) listen(); } else problem(tr('Hãy quét mã QR trên màn hình để vào đúng buổi hát.'));
