import { tr } from './lang.js';
import SignalsmithStretch from './vendor/SignalsmithStretch.mjs';
import { playDash } from './dash.js';
import { drawQr } from './qr.js';
import { createEffects } from './effects.js';
import { createLane } from './lane.js';
import { createWall } from './wall.js';
import { PARTS } from '/lib/score.mjs';
const $ = (id) => document.getElementById(id);
const video = $('file'), beat = $('beat'), singer = $('singer'); // beat, singer: phần nhạc và tiếng ca sĩ đã tách, chạy song song với hình
let turn = 0, dash = null, player = null, kind = null, volume = 100, apiReady = null, state = 'idle', request = 0;
let rate = 1, trim = 1, trimGoal = 1; // rate: tốc độ bài. trim: mức hạ để các bài to bằng nhau

const report = (extra = {}) => {
  let time = 0, duration = 0;
  if (kind === 'youtube' && player && player.getCurrentTime) { time = player.getCurrentTime() || 0; duration = player.getDuration() || 0; }
  if (kind === 'file') { time = video.currentTime; duration = video.duration || 0; }
  kara.sendStatus({ turn, state, time, duration, at: Date.now(), ...extra }); // at: bài ở giây đó vào lúc nào, để khớp với bản thu dù tin tới muộn
};
const setState = (s, extra) => { state = s; waitForYouTube(s); report(extra); };
const fail = (code, message) => { state = 'error'; report({ error: code, message }); };

function clear() {
  request++;
  holding = false; $('cardBar').hidden = true;
  if (player) { player.destroy(); player = null; }
  if (dash) { dash.stop(); dash = null; }
  video.pause(); video.removeAttribute('src'); video.load();
  setSplit(null);
  lane.set([]);
}

function loadApi() {
  apiReady ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = resolve;
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { apiReady = null; s.remove(); reject(new Error(tr('Không tải được YouTube. Kiểm tra kết nối mạng.'))); };
    document.head.append(s);
  });
  return apiReady;
}

// Trình phát YouTube tự chọn độ nét theo cỡ khung. Trên màn hình 4K nó phát bản 2160p nên bị giật, vì vậy khung được dựng ở cỡ Full HD rồi phóng to cho kín màn hình.
let widest = 1920;
function fitYouTube() { document.documentElement.style.setProperty('--k', Math.max(1, (innerWidth * devicePixelRatio) / widest).toFixed(4)); }
addEventListener('resize', fitYouTube); fitYouTube();
const wall = createWall($('wall'), loadApi, (w) => kara.sendStatus({ turn, wall: w }));
const YT_ERRORS = {
  2: tr('Mã video không hợp lệ.'), 5: tr('Trình phát gặp lỗi với video này.'), 100: tr('Video đã bị xóa hoặc để riêng tư.'),
  101: tr('Chủ video không cho phát ngoài YouTube. Hãy chọn bản khác.'), 150: tr('Chủ video không cho phát ngoài YouTube. Hãy chọn bản khác.'),
  153: tr('YouTube chưa nhận ra phần mềm (lỗi 153).'),
};

async function load(item) {
  clear();
  wall.show(false);
  const mine = request;
  kind = item.type;
  $('card').hidden = true;
  $('fx').hidden = item.type !== 'file';
  $('score').hidden = $('final').hidden = true;
  liveSides = [null, null]; shownSide = null;
  if (item.type === 'youtube') { notes.length = 0; $('say').hidden = true; }
  setKey(0); rate = 1; video.playbackRate = 1;
  setState('loading', { error: null, message: '' });

  if (item.type === 'file') {
    if ($('yt')) $('yt').hidden = true;
    video.hidden = false;
    if (item.beat) setSplit(item, true);
    setVolumes();
    lane.set(item.notes);
    if (item.start) video.addEventListener('loadedmetadata', () => { if (mine === request) video.currentTime = item.start; }, { once: true });
    if (item.live) dash = playDash(video, item.live, (e) => { if (mine === request) fail('tải', e.message); });
    else video.src = item.url;
    if (item.paused) setState('paused'); else video.play().catch(() => {});
    return;
  }

  video.hidden = true;
  $('yt')?.remove();
  const box = document.createElement('div');
  box.id = 'yt';
  document.body.prepend(box);
  try { await loadApi(); } catch (e) { if (mine === request) fail('mạng', e.message); return; }
  if (mine !== request) return;
  player = new YT.Player('yt', {
    width: '100%', height: '100%', videoId: item.id,
    playerVars: { autoplay: 1, start: item.start || 0, playsinline: 1, rel: 0, origin: location.origin },
    events: {
      onReady: (e) => {
        if (mine !== request) return;
        e.target.setVolume(volume);
        const title = e.target.getVideoData?.().title;
        if (title) report({ title });
      },
      onStateChange: (e) => {
        if (mine !== request) return;
        const s = { [-1]: 'loading', 0: 'ended', 1: 'playing', 2: 'paused', 3: 'buffering', 5: 'loading' }[e.data];
        if (s) setState(s);
      },
      onError: (e) => { if (mine === request) fail(e.data, YT_ERRORS[e.data] || tr`YouTube báo lỗi ${e.data}.`); },
    },
  });
}

video.addEventListener('playing', () => setState('playing'));
video.addEventListener('pause', () => { if (kind === 'file' && !video.ended && video.src && state !== 'error') setState('paused'); });
video.addEventListener('waiting', () => setState('buffering'));
video.addEventListener('ended', () => setState('ended'));
video.addEventListener('error', () => {
  if (kind === 'file' && video.getAttribute('src') && !dash) fail('file', tr('Không đọc được file này.'));
});

// Đã có sẵn dữ liệu phía trước mà hình vẫn đứng 4 giây (bộ giải mã của card đồ họa bị kẹt): tua nhẹ tại chỗ để nó chạy lại.
let stuck = 0;
setInterval(() => {
  const t = video.currentTime, b = video.buffered; let ahead = 0;
  for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.1 && b.end(i) > t) ahead = b.end(i) - t;
  if (kind !== 'file' || holding || video.paused || video.ended || video.readyState > 2 || ahead < 1.5) { stuck = 0; return; }
  if (++stuck < 4) return;
  stuck = 0; video.currentTime = t + 0.05; kara.sendStatus({ turn, stuck: t });
}, 1000);
// Mỗi giây báo đã phát và bỏ bao nhiêu hình, để main.js biết máy có đuối sức không (lib/strain.js).
let counted = null;
setInterval(() => {
  const q = kind === 'file' && !holding && !video.paused && !video.seeking && video.readyState > 2 ? video.getVideoPlaybackQuality() : null, old = counted;
  counted = q && { request, at: performance.now(), all: q.totalVideoFrames, dropped: q.droppedVideoFrames };
  if (q && old?.request === request && q.totalVideoFrames > old.all) kara.sendStatus({ turn, smooth: { frames: q.totalVideoFrames - old.all, dropped: q.droppedVideoFrames - old.dropped, seconds: (counted.at - old.at) / 1000 } });
}, 1000);

// ---------- Giọng ca sĩ đã tách ----------
// Hình vẫn là video gốc. Khi tắt giọng ca sĩ, tiếng của video được thay bằng phần nhạc đã tách (beat), kèm tiếng ca sĩ nhỏ hơn nếu muốn.
// Đang tách dở mà tua tới chỗ chưa có thì nghe tạm tiếng gốc, có rồi tự chuyển.
let voiceLevel = 0, swapped = false, hush = 0, flips = 0; // swapped: tiếng đang nghe là phần nhạc đã tách. hush: chờ tiếng đã tách tới lúc này, trước đó đừng để lọt giọng ca sĩ
function setSplit(item, fresh = false) {
  swapped = false; hush = fresh ? performance.now() + 2500 : 0;
  for (const [e, url] of [[beat, item?.beat], [singer, item?.voice]]) { e.pause(); if (url) e.src = url; else { e.removeAttribute('src'); e.load(); } }
  setVolumes();
}
function setVolumes() {
  const v = (volume / 100) * trim;
  video.volume = swapped || (hush > performance.now() && voiceLevel < 1) ? 0 : v;
  beat.volume = swapped ? v : 0;
  singer.volume = swapped ? v * voiceLevel : 0;
  if (!swapped && video.playbackRate !== rate) video.playbackRate = rate;
}
const near = (e, off, wide) => { e.playbackRate = rate * (Math.abs(off) > 0.012 ? 1 - Math.max(-wide, Math.min(wide, off * 0.6)) : 1); };
function followVoice() {
  if (kind !== 'file' || !beat.getAttribute('src')) return;
  if (voiceLevel >= 1 || video.paused || video.ended || video.seeking || state === 'buffering') { beat.pause(); singer.pause(); if (voiceLevel >= 1) swapped = false; setVolumes(); return; }
  if (beat.paused) { beat.currentTime = video.currentTime + 0.03; beat.play().catch(() => {}); }
  const off = beat.currentTime - video.currentTime, sounds = !beat.seeking && beat.readyState >= 3;
  if (Math.abs(off) > 0.3) { swapped = false; if (!beat.seeking) beat.currentTime = video.currentTime + 0.06; }
  // Chưa chuyển thì chỉnh phần nhạc cho khớp hình. Chuyển rồi thì để yên phần nhạc, chỉnh tốc độ hình (hình đã tắt tiếng).
  else if (!sounds) { if (swapped) flips++; swapped = false; }
  else if (swapped) near(video, -off, 0.08);
  else if (Math.abs(off) < 0.035) { swapped = true; flips++; beat.playbackRate = rate; hush = 0; } else near(beat, off, 0.12);
  setVolumes();
  if (voiceLevel === 0 || !swapped) { singer.pause(); return; }
  const late = singer.currentTime - beat.currentTime;
  if (Math.abs(late) > 0.12) singer.currentTime = beat.currentTime + (singer.paused ? 0.02 : 0.05);
  singer.playbackRate = rate * (Math.abs(late) > 0.015 && Math.abs(late) <= 0.12 ? 1 - Math.sign(late) * 0.02 : 1); // lệch chút ít thì chạy nhanh chậm nhẹ cho khớp dần
  if (singer.paused) singer.play().catch(() => {});
}
beat.addEventListener('error', () => { if (beat.getAttribute('src')) setSplit(null); }); // không đọc được thì hát với tiếng gốc
for (const e of ['playing', 'pause', 'seeked', 'waiting', 'ended']) video.addEventListener(e, followVoice);
for (const e of ['canplay', 'waiting', 'playing']) beat.addEventListener(e, followVoice);
setInterval(() => { if (trim !== trimGoal) { trim += Math.max(-0.02, Math.min(0.02, trimGoal - trim)); setVolumes(); } followVoice(); }, 80);
const lane = createLane($('lane'), () => video.currentTime, (t) => (duel?.kind === 'chung' && duel.singing && duel.plan ? ['#8fc4ff', '#ffa3cd', '#dfe5ff'][roleOf(sideAt(t))] : '#dfe5ff')); // thi chung một bài: nốt của bên nào mang màu bên đó

// ---------- Đổi tông, làm tiếng chậm lại cho khớp hình, và chọn loa (chỉ với file và video đã tải) ----------
let audio = null, stretch = null, direct = null, delay = null, making = null, key = 0, lag = 0;
function openAudio() {
  making ??= (async () => {
    audio = new AudioContext({ latencyHint: 'playback' });
    direct = audio.createGain(); delay = audio.createDelay(1);
    const both = audio.createGain();
    for (const x of [video, beat, singer]) audio.createMediaElementSource(x).connect(both);
    both.connect(delay).connect(direct).connect(audio.destination);
    delay.delayTime.value = lag;
    pickSpeaker();
    stretch = await SignalsmithStretch(audio);
    delay.connect(stretch);
    stretch.connect(audio.destination);
  })();
  return making.then(() => audio.resume());
}
// TV thường hiện hình chậm hơn tiếng một chút. Cho tiếng chờ chừng đó thì chữ và nhạc lại khớp nhau.
async function setLag(seconds) {
  lag = seconds;
  if (!audio && !lag) return;
  await openAudio();
  delay.delayTime.setTargetAtTime(lag, audio.currentTime, 0.05);
}
// Loa đã chọn mà đang rút ra thì dùng tạm loa của Windows, cắm lại là tự về.
let speaker = '', speakerId = '';
const plainName = (label) => label.replace(/^(Default|Communications|Mặc định|Liên lạc) - /, '');
async function pickSpeaker(name = speaker) {
  speaker = name;
  const all = name ? await navigator.mediaDevices.enumerateDevices() : [];
  speakerId = all.find((d) => d.kind === 'audiooutput' && !['default', 'communications'].includes(d.deviceId) && plainName(d.label) === speaker)?.deviceId || '';
  effects.speaker(speakerId);
  for (const x of audio ? [audio] : [video, beat, singer]) if (x.sinkId !== speakerId) await x.setSinkId(speakerId).catch(() => {}); // đã nối vào bộ đổi tông thì tiếng ra theo bộ đó
}
navigator.mediaDevices?.addEventListener('devicechange', () => { if (speaker) pickSpeaker(); });
async function setKey(value) {
  key = Math.max(-6, Math.min(6, value));
  if (kind !== 'file' && key !== 0) return;
  if (!audio && key === 0) return;
  await openAudio();
  direct.gain.setTargetAtTime(key === 0 ? 1 : 0, audio.currentTime, 0.02);
  await stretch.schedule({ active: key !== 0, semitones: key, formantCompensation: false });
  if (key !== 0) report({ pitch: { ok: true, semitones: key, latencyMs: Math.round((await stretch.latency()) * 1000) } });
}

window.__test = { sound: () => ({ rate: video.playbackRate, beatRate: beat.playbackRate, trim, lag: delay?.delayTime.value ?? 0, speaker, sink: video.sinkId, audioSink: audio?.sinkId ?? null, volume: video.volume }), nodes: () => ({ audio, stretch, direct }), effects: () => effects.test(), lane: () => lane.test(), wall: () => wall.test(), widest: (x) => { widest = x; fitYouTube(); }, singer: () => ({ off: singer.currentTime - beat.currentTime, playing: !singer.paused, volume: singer.volume, level: voiceLevel }), beat: () => ({ on: swapped, flips, off: beat.currentTime - video.currentTime, volume: beat.volume, video: video.volume, rate: video.playbackRate }) }; // dùng cho tự kiểm tra

// ---------- Hiệu ứng, emoji và lời nhắn ----------
const effects = createEffects($('fx'));
const canDraw = () => kind !== 'youtube'; // không vẽ đè lên trình phát chính thức của YouTube
const notes = [];
let noteTimer = null, showing = null;
function say(note) { if (notes.length < 6 && canDraw()) notes.push(note); if (notes.length && $('say').hidden) nextNote(); }
// Đang có lời chúc to thì lời nhắn đợi, vì xếp chồng cả hai sẽ che tới lời bài hát.
function nextNote() {
  clearTimeout(noteTimer);
  const note = showing = $('greet').hidden ? notes.shift() : null;
  $('say').hidden = !note;
  if (!note) return;
  $('say').querySelector('b').textContent = note.by;
  $('say').querySelector('span').textContent = note.text;
  $('say').style.animation = 'none'; void $('say').offsetWidth; $('say').style.animation = '';
  noteTimer = setTimeout(nextNote, 6000);
}
// Lời chúc to giữa màn hình, kèm bóng bay và pháo giấy.
let greetTimer = null;
function greet(text) {
  if (!canDraw()) return;
  const box = $('greet');
  if (showing && !$('say').hidden) notes.unshift(showing);
  box.textContent = text; box.hidden = false; nextNote();
  box.style.animation = 'none'; void box.offsetWidth; box.style.animation = '';
  effects.play('balloons'); effects.play('confetti');
  clearTimeout(greetTimer); greetTimer = setTimeout(() => { box.hidden = true; nextNote(); }, 7000);
}
// Ảnh của bạn, hiện vài giây cùng với tiếng.
let ownTimer = null;
function showOwn(url) {
  if (!canDraw()) return;
  const img = $('own');
  img.onload = () => { img.hidden = false; img.style.animation = 'none'; void img.offsetWidth; img.style.animation = ''; clearTimeout(ownTimer); ownTimer = setTimeout(() => { img.hidden = true; img.removeAttribute('src'); }, 4500); };
  img.onerror = () => { img.hidden = true; };
  img.src = ''; img.src = url; // ảnh động chạy lại từ đầu
}
// Chữ chạy ở mép trên, chỉ khi không có ai đang hát.
let ticker = '';
function setTicker(text) {
  if (text === ticker) return;
  ticker = text;
  const line = $('ticker').firstElementChild;
  line.textContent = text; line.style.animationDuration = `${Math.round(14 + text.length * 0.16)}s`;
  placeQr();
}
// Không khí ngày lễ: màu và lời chào của màn hình chờ, cánh hoa, tuyết hoặc bóng bay rơi nhẹ.
const HELLO = { tet: tr('Chúc mừng năm mới'), noel: tr('Giáng sinh vui vẻ'), 'sinh-nhat': tr('Chúc mừng sinh nhật') };
let mood = '';
function setMood(name) {
  mood = HELLO[name] ? name : '';
  document.body.dataset.mood = mood;
  if ($('cardLabel').dataset.plain) $('cardLabel').textContent = HELLO[mood] || 'KaraPC';
  placeQr();
}

// ---------- Thẻ giữa màn hình, tên bài phía trên và mã QR ----------
function card({ label = 'KaraPC', title = tr('Chọn một bài để bắt đầu'), text = '', idle = false } = {}) {
  clear();
  kind = null; state = 'idle';
  if ($('yt')) $('yt').hidden = true;
  video.hidden = true; $('fx').hidden = false; $('score').hidden = $('final').hidden = true; $('card').hidden = false;
  const plain = label === 'KaraPC';
  $('cardLabel').textContent = plain ? HELLO[mood] || label : label; $('cardLabel').dataset.plain = plain ? 1 : '';
  $('cardLogo').hidden = !plain;
  $('cardTitle').textContent = title;
  $('cardText').textContent = text;
  wall.show(idle);
  placeQr();
}

// Bài phải đợi một lát mới hát tiếp được (đang tách lời, đang chấm lại). Bài đang phát thì dừng ở đó, thẻ che lên trên.
let holding = false;
function hold({ label, title, text, percent = null }) {
  const fresh = !holding; holding = true;
  if (fresh && kind === 'file') video.pause();
  $('score').hidden = $('final').hidden = $('cardLogo').hidden = true; $('card').hidden = $('cardBar').hidden = false;
  $('cardLabel').textContent = label; $('cardLabel').dataset.plain = ''; $('cardTitle').textContent = title; $('cardText').textContent = text;
  if (percent === null) $('cardBar').removeAttribute('value'); else $('cardBar').value = percent;
  if (fresh) placeQr();
}
function release() {
  if (!holding) return;
  holding = false; $('cardBar').hidden = true;
  if (kind !== 'file') return;
  $('card').hidden = true; placeQr();
  video.play().catch(() => {});
}

// ---------- Điểm ----------
function showLive(score) { $('live').hidden = score === null; if (score !== null) $('live').textContent = tr`Điểm ${score}`; }
function showScore({ result, next }) {
  card(); // dọn bài vừa hát, rồi thay nội dung thẻ bằng điểm
  const mine = request, box = $('score'), get = (c) => box.querySelector('.' + c), started = performance.now(), RUN = 1900;
  $('card').hidden = true; box.hidden = false;
  get('who').textContent = result.by ? tr`Điểm của ${result.by}` : tr('Điểm của bạn');
  get('song').textContent = result.title;
  get('say').textContent = result.comment;
  get('rank').textContent = result.total > 1 ? tr`Hạng ${result.rank} trong ${result.total} lượt hát của buổi này` : '';
  get('next').hidden = !next;
  if (next) get('next').textContent = tr`Bài tiếp theo: ${next.title}${next.who ? ` (${next.who})` : ''}`;
  get('parts').replaceChildren(...Object.entries(PARTS).filter(([k]) => result.parts[k] != null).map(([k, name]) => {
    const row = document.createElement('div'), label = document.createElement('span'), bar = document.createElement('i'), fill = document.createElement('u');
    label.textContent = k === 'note' && result.notes ? `${tr(name)} ${result.right}/${result.notes}` : tr(name); fill.style.width = `${Math.round(result.parts[k] * 100)}%`;
    bar.append(fill); row.append(label, bar);
    return row;
  }));
  box.classList.remove('done');
  placeQr();
  if (result.celebrate) effects.roll(RUN / 1000);
  (function count(t) {
    if (mine !== request) return;
    const p = Math.min(1, Math.max(0, t - started) / RUN);
    get('number').textContent = Math.round(result.score * (1 - (1 - p) ** 2));
    get('number').style.setProperty('--p', `${result.score * (1 - (1 - p) ** 2)}%`);
    if (p < 1) return requestAnimationFrame(count);
    box.classList.add('done');
    if (result.celebrate) effects.celebrate(result.score);
  })(started);
}

// ---------- Thi hát ----------
let duel = null, liveSides = [null, null], shownSide = null;
const sideAt = (t) => { let s = duel.side; if (duel.kind === 'chung') { s = 0; for (const [from, who] of duel.plan || []) if (t >= from) s = who; } return s; };
// Bên này đang hát lời nam (0) hay lời nữ (1). Bấm đổi lời thì hai bên đổi cho nhau.
const roleOf = (side) => (side === 2 ? 2 : duel.flip ? 1 - side : side);
function showDuel() {
  const at = $('final').hidden && duel ? duel : null, box = $('duel');
  box.hidden = !at || $('info').hidden;
  $('info').classList.toggle('duel', !box.hidden); $('info').classList.toggle('turns', !!at?.singing);
  if (!at) { $('turn').hidden = true; shownSide = null; return; }
  const t = kind === 'youtube' ? player?.getCurrentTime?.() || 0 : video.currentTime, side = sideAt(t), [left, mid, right] = box.children;
  [left, right].forEach((e, i) => {
    e.classList.toggle('on', i === side || side === 2);
    if (duel.kind === 'chung') e.dataset.role = roleOf(i); else delete e.dataset.role;
    e.querySelector('em').textContent = duel.names[i];
    e.querySelector('b').textContent = (duel.kind === 'chung' ? liveSides[i] : duel.scores[i]) ?? '–';
  });
  mid.textContent = duel.votes[0] + duel.votes[1] ? tr`phiếu ${duel.votes[0]} : ${duel.votes[1]}` : tr('đấu với');
  // Hát chung một bài: báo trước 3 giây khi sắp đổi người.
  const change = duel.kind === 'chung' && duel.plan?.find(([from]) => from > t && from - t <= 3 && from - (duel.plan.findLast(([x]) => x <= t)?.[0] ?? 0) > 5), who = (i) => (i === 2 ? tr('cả hai') : duel.names[i]), just = duel.kind === 'chung' && duel.singing && side !== shownSide && state === 'playing';
  if (just) { shownSide = side; clearTimeout(showDuel.timer); showDuel.fresh = true; showDuel.timer = setTimeout(() => { showDuel.fresh = false; }, 2500); }
  $('turn').hidden = !(change || showDuel.fresh) || !duel.singing || state !== 'playing';
  $('turn').classList.toggle('quick', duel.how !== 'doan' && duel.kind === 'chung'); // đổi người từng câu thì báo nhỏ hơn, không che hình
  $('turn').dataset.role = duel.kind === 'chung' ? roleOf(change ? change[1] : side) : 2;
  if (!$('turn').hidden) $('turn').textContent = change ? tr`${change[1] === 2 ? tr('Cả hai') : who(change[1])} chuẩn bị: ${Math.ceil(change[0] - t)}` : tr`Tới lượt ${who(side)}`;
}
function showFinal({ final: f, next, celebrate }) {
  card();
  $('card').hidden = true; $('final').hidden = false;
  $('final').querySelector('.win').textContent = f.winner === null ? tr('Hai bên hòa nhau!') : tr`${f.names[f.winner]} thắng!`;
  $('final').querySelector('.pair').replaceChildren(...f.names.map((name, i) => {
    const box = document.createElement('div'), put = (tag, text) => { const e = document.createElement(tag); e.textContent = text; box.append(e); };
    box.classList.toggle('best', f.winner === i);
    put('b', name); put('strong', f.total[i]);
    put('span', f.votes[0] + f.votes[1] ? tr`${f.points[i]} điểm hát, ${f.votes[i]} phiếu${f.bonus[i] ? ` (+${f.bonus[i]})` : ''}` : tr('điểm hát'));
    return box;
  }));
  $('final').querySelector('.then').textContent = next ? tr`Bài tiếp theo: ${next.title}` : '';
  placeQr();
  if (celebrate) effects.celebrate(95);
}

// Khi vừa phát hoặc dừng, trình phát YouTube hiện tên video và nút của họ. Chờ chúng ẩn rồi mới hiện tên bài.
let titleGone = false, titleTimer = null;
function waitForYouTube(s) {
  if (s === 'buffering' || (s === 'playing' && (titleGone || titleTimer))) return;
  clearTimeout(titleTimer);
  titleGone = false;
  titleTimer = s === 'playing' ? setTimeout(() => { titleTimer = null; titleGone = true; placeQr(); }, 4000) : null;
  placeQr();
}

let qr = { url: '', show: false }, named = false;
function placeQr() {
  const onCard = !$('card').hidden || !$('score').hidden || !$('final').hidden, away = onCard || (kind === 'youtube' && !titleGone); // thẻ giữa màn hình đã ghi tên bài và có mã QR
  $('info').hidden = !named || away;
  $('cardQr').hidden = !qr.url || $('card').hidden;
  $('cornerQr').hidden = !qr.url || !qr.show || away;
  $('info').classList.toggle('qr', !$('cornerQr').hidden);
  $('ticker').hidden = !ticker || !onCard;
  effects.air(onCard ? mood : '');
  showDuel();
}
function setQr({ url, show }) {
  if (url !== qr.url) for (const id of ['cardQrCode', 'cornerQr']) drawQr($(id), url);
  qr = { url, show };
  placeQr();
}

function info({ now, next, waiting }) {
  const put = (id, song) => {
    $(id).hidden = !song;
    if (!song) return;
    $(id).querySelector('b').textContent = song.title;
    $(id).querySelector('span').textContent = song.by || '';
  };
  put('now', now);
  put('next', next);
  $('next').querySelector('small').textContent = waiting > 1 ? tr`Bài tiếp theo (còn ${waiting} bài)` : tr('Bài tiếp theo');
  named = !!(now || next);
  placeQr();
}

kara.onCommand((cmd) => {
  if (cmd.turn !== undefined) turn = cmd.turn;
  if (cmd.name === 'notice') card(cmd);
  if (cmd.name === 'hold') hold(cmd);
  if (cmd.name === 'release') release();
  if (cmd.name === 'idle') card({ idle: true });
  if (cmd.name === 'wall') wall.set(cmd.id, cmd.src);
  if (cmd.name === 'info') info(cmd);
  if (cmd.name === 'qr') setQr(cmd);
  if (cmd.name === 'key') setKey(cmd.value);
  if (cmd.name === 'live') showLive(cmd.score);
  if (cmd.name === 'score') showScore(cmd);
  if (cmd.name === 'final') showFinal(cmd);
  if (cmd.name === 'duel') { duel = cmd.duel; showDuel(); }
  if (cmd.name === 'duel-live') { liveSides = cmd.scores; showDuel(); }
  if (cmd.name === 'recording') $('rec').hidden = !cmd.on;
  if (cmd.name === 'options') { effects.setVolume(cmd.fxVolume / 100); lane.options(cmd); setTicker(cmd.ticker || ''); setMood(cmd.mood); setLag((cmd.lag || 0) / 1000); if ((cmd.speaker || '') !== speaker) pickSpeaker(cmd.speaker || ''); }
  if (cmd.name === 'light') video.style.filter = cmd.on ? 'brightness(1.0001)' : ''; // khung xem lại thôi chép hình thì trình duyệt đưa video sang lớp phủ riêng, lớp đó hụt hình khi có hiệu ứng vẽ đè (đo trên Intel UHD 630: bỏ 280 hình trong 14 giây, có bộ lọc này thì còn 10)
  if (cmd.name === 'rate' && kind === 'file') { rate = cmd.value / 100; video.playbackRate = beat.playbackRate = singer.playbackRate = rate; }
  if (cmd.name === 'trim') { trimGoal = cmd.value; if (cmd.now) trim = trimGoal; setVolumes(); }
  if (cmd.name === 'greet') greet(cmd.text);
  if (cmd.name === 'voice') { voiceLevel = cmd.level; setVolumes(); followVoice(); }
  if (cmd.name === 'split' && cmd.turn === turn) setSplit(cmd.item, cmd.fresh);
  if (cmd.name === 'notes' && kind === 'file') lane.set(cmd.notes);
  if (cmd.name === 'sing') lane.sing(cmd);
  if (cmd.name === 'effect') { effects.play(cmd.effect, { url: cmd.url, visual: canDraw() }); if (cmd.image) showOwn(cmd.image); }
  if (cmd.name === 'emoji' && canDraw()) effects.emoji(cmd.emoji);
  if (cmd.name === 'say') say(cmd);
  const yt = kind === 'youtube' && player && player.playVideo ? player : null;
  const file = kind === 'file' ? video : null;
  if (cmd.name === 'load') { load(cmd.item); placeQr(); }
  if (cmd.name === 'toggle') {
    if (state === 'playing' || state === 'buffering') { yt?.pauseVideo(); file?.pause(); } else { yt?.playVideo(); file?.play().catch(() => {}); }
  }
  if (cmd.name === 'restart') { release(); yt?.seekTo(0, true); yt?.playVideo(); if (file) { file.currentTime = 0; file.play().catch(() => {}); } }
  if (cmd.name === 'seek') { yt?.seekTo(cmd.time, true); if (file) file.currentTime = cmd.time; }
  if (cmd.name === 'volume') { volume = cmd.value; yt?.setVolume(volume); setVolumes(); }
});
setInterval(() => { if (kind && state !== 'error') { report(); if (duel) showDuel(); } }, 250);
