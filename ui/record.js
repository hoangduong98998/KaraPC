// Thu giọng người hát và nhạc thành hai phần riêng, để sau này chỉnh to nhỏ và khớp nhịp được. Và phần nghe lại.
import { tr } from './lang.js';
import { icon } from './icons.js';
const RATE = 48000;
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };

export function createRecorder({ onError = () => {} } = {}) {
  let ctx, node, mic = null, micNode = null, tab = null, active = null, turn = 0;
  function plugMic(stream) {
    mic = stream;
    micNode?.disconnect(); micNode = null;
    if (node && mic) { micNode = ctx.createMediaStreamSource(mic); micNode.connect(node, 0, 0); }
  }
  async function start(round) {
    const mine = ++turn;
    active = { round, id: null };
    try {
      if (!ctx) { ctx = new AudioContext({ sampleRate: RATE }); await ctx.audioWorklet.addModule('/ui/record-worklet.js'); }
      await ctx.resume();
      await kara.recordSource();
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      for (const t of stream.getVideoTracks()) { t.stop(); stream.removeTrack(t); } // chỉ cần tiếng
      const { id, error } = await kara.recordBegin({ round, rate: RATE, mic: !!mic });
      if (mine !== turn || error) { for (const t of stream.getTracks()) t.stop(); if (id) kara.recordEnd(id); if (error) throw new Error(error); return; }
      tab = stream;
      node = new AudioWorkletNode(ctx, 'record', { numberOfInputs: 2, numberOfOutputs: 1, channelCountMode: 'max' });
      node.connect(ctx.destination); // đầu ra luôn im lặng, nối vào để bộ thu được chạy
      ctx.createMediaStreamSource(tab).connect(node, 0, 1);
      node.port.onmessage = ({ data }) => { if (data.pcm) kara.recordChunk(id, data.pcm); };
      active.id = id;
      plugMic(mic);
      node.port.postMessage({ hold: active.hold !== false });
    } catch (e) { if (mine === turn) active = { round, failed: true }; onError(e); }
  }
  async function stop() {
    turn++;
    const old = active, n = node, t = tab;
    active = null; node = null; tab = null;
    if (!old?.id) return;
    await new Promise((ok) => { const after = n.port.onmessage; n.port.onmessage = (e) => { after(e); if (e.data.flushed) ok(); }; n.port.postMessage({ hold: true, flush: true }); setTimeout(ok, 500); });
    for (const x of t.getTracks()) x.stop();
    micNode?.disconnect(); micNode = null;
    n.disconnect();
    kara.recordEnd(old.id);
  }
  return {
    // round: lượt hát cần thu, 0 là không thu. playing: nhạc đang chạy thì mới ghi.
    follow(round, playing) {
      if ((active?.round || 0) !== round) { if (active) stop(); if (round && playing) start(round); }
      if (active) { active.hold = !playing; node?.port.postMessage({ hold: !playing }); }
    },
    plugMic, active: () => !!active?.id,
    source: () => tab?.getAudioTracks()[0]?.getSettings().deviceId || '',
  };
}

// Danh sách bản thu, nghe lại, chỉnh rồi lưu.
export function createRecordings(box, { drawQr, busy }) {
  let ctx = null, open = null, sound = null, playing = null, key = '';
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function pause() { if (!playing) return; for (const n of playing.nodes) { n.onended = null; n.stop(); } playing = null; }
  const where = () => (playing ? Math.min(sound.seconds, playing.from + ctx.currentTime - playing.at) : sound?.pos || 0);
  function play(pos, set) {
    pause();
    const at = ctx.currentTime + 0.05, voice = ctx.createBufferSource(), music = ctx.createBufferSource(), gv = ctx.createGain(), gm = ctx.createGain(), late = set.lag;
    voice.buffer = sound.voice; music.buffer = sound.music; gv.gain.value = set.voice * sound.gain; gm.gain.value = set.music;
    voice.connect(gv).connect(ctx.destination); music.connect(gm).connect(ctx.destination);
    const v = pos + late; // giọng tới micro trễ một chút, nên phát giọng sớm lên chừng đó
    voice.start(at + Math.max(0, -v), Math.max(0, v)); music.start(at, pos);
    playing = { nodes: [voice, music], at, from: pos, gv, gm };
    music.onended = () => { playing = null; sound.pos = 0; draw(true); };
  }
  async function load(r) {
    const { url, gain } = await kara.recordOpen(r.id), raw = new Int16Array(await (await fetch(url)).arrayBuffer()), n = Math.floor(raw.length / 3);
    ctx ??= new AudioContext();
    const voice = ctx.createBuffer(1, n, r.rate), music = ctx.createBuffer(2, n, r.rate), a = voice.getChannelData(0), L = music.getChannelData(0), R = music.getChannelData(1);
    for (let i = 0; i < n; i++) { a[i] = raw[3 * i] / 32768; L[i] = raw[3 * i + 1] / 32768; R[i] = raw[3 * i + 2] / 32768; }
    return { id: r.id, voice, music, gain, seconds: n / r.rate, pos: 0 };
  }
  const kept = new Map(); // lời báo và mã QR của các bản vừa lưu
  let list = [], set = { voice: 1, music: 1, lag: 0.12 };
  function details(r) {
    const note = el('p', { className: 'muted', textContent: kept.get(r.id)?.text || (r.saved ? tr`Đã lưu: ${r.saved}` : r.renamed ? tr('Đã đổi tên người hát. Bấm "Lưu file" để file mang tên mới.') : '') }), qr = el('div', { className: 'qr' });
    if (kept.get(r.id)?.link) drawQr(qr, kept.get(r.id).link);
    const button = el('button', { textContent: tr('Nghe'), onclick: async () => {
      if (playing) { sound.pos = where(); pause(); button.textContent = tr('Nghe'); return; }
      if (busy()) { note.textContent = tr('Dừng bài đang phát rồi nghe lại.'); return; }
      if (sound?.id !== r.id) { button.disabled = true; note.textContent = tr('Đang mở bản thu...'); try { sound = await load(r); note.textContent = ''; } catch { note.textContent = tr('Không mở được bản thu này.'); } button.disabled = false; if (sound?.id !== r.id) return; }
      play(sound.pos, set); button.textContent = tr('Dừng');
    } });
    const seek = el('input', { type: 'range', min: 0, max: 1000, value: 0, ariaLabel: tr('Vị trí bản thu'), onchange: (e) => { if (sound?.id !== r.id) return; sound.pos = (e.target.value / 1000) * sound.seconds; if (playing) play(sound.pos, set); } });
    const slide = (label, name, min, max, step, show) => { const out = el('span', { className: 'muted', textContent: show(set[name]) }); return el('label', { className: 'slide' }, el('span', { textContent: label }), el('input', { type: 'range', min, max, step, value: set[name], oninput: (e) => { set[name] = +e.target.value; out.textContent = show(set[name]); if (playing && name !== 'lag') { playing.gv.gain.value = set.voice * sound.gain; playing.gm.gain.value = set.music; } }, onchange: () => { if (playing && name === 'lag') play(where(), set); } }), out); };
    const percent = (v) => `${Math.round(v * 100)}%`;
    const save = el('button', { className: 'primary', textContent: tr('Lưu file'), onclick: async () => {
      save.disabled = true; note.textContent = tr('Đang lưu...');
      const x = await kara.recordSave(r.id, set);
      save.disabled = false;
      if (x.error) { note.textContent = tr`Chưa lưu được. ${x.error}`; return; }
      kept.set(r.id, { link: x.link, text: tr`Đã lưu: ${x.name}.${x.link ? tr(' Quét mã để tải về điện thoại cùng Wi-Fi.') : ''}` });
      draw(true);
    } });
    const timer = setInterval(() => { if (!button.isConnected) return clearInterval(timer); if (sound?.id === r.id && document.activeElement !== seek) seek.value = (where() / sound.seconds) * 1000; button.textContent = playing && sound?.id === r.id ? tr('Dừng') : tr('Nghe'); }, 250);
    return el('div', { className: 'edit' }, el('div', { className: 'bar' }, button, seek), slide(tr('Giọng'), 'voice', 0, 2, 0.05, percent), slide(tr('Nhạc'), 'music', 0, 2, 0.05, percent),
      slide(tr('Khớp giọng'), 'lag', -0.1, 0.5, 0.01, (v) => `${Math.round(v * 1000)} ms`), el('div', { className: 'bar' }, save, el('button', { textContent: tr('Mở thư mục'), onclick: () => kara.recordFolder() })), note, qr);
  }
  function draw(force) {
    const k = JSON.stringify([list, open]);
    if (k === key && !force || box.querySelector('.who:focus')) return; // đang gõ tên thì khoan vẽ lại
    key = k;
    box.replaceChildren(...list.map((r) => {
      const field = (value, placeholder, ariaLabel) => { const e = el('input', { className: 'who', type: 'text', value: value || '', maxLength: 60, placeholder, ariaLabel, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, onchange: () => { const names = [one.value, two.value]; kept.delete(r.id); setTimeout(() => kara.recordName(r.id, ...names)); }, onblur: () => setTimeout(draw) }); e.setAttribute('list', 'names'); return e; };
      const one = field(r.by, tr('Tên người hát'), tr`Tên người hát bản thu ${r.title}`), two = field(r.by2, tr('Hát cùng?'), tr`Tên người hát cùng bản thu ${r.title}`);
      const head = el('div', { className: 'line' },
        el('button', { className: 'text', ariaExpanded: open === r.id, onclick: () => { pause(); open = open === r.id ? null : r.id; draw(); } }, el('b', { textContent: r.title, title: r.title }), el('span', { className: 'muted', textContent: [r.time, fmt(r.seconds), r.score != null && tr`${r.score} điểm`, r.saved && tr('đã lưu')].filter(Boolean).join(' · ') })), el('div', { className: 'pairs' }, one, two),
        el('button', { title: tr('Xóa bản thu'), ariaLabel: tr`Xóa bản thu ${r.title}`, onclick: () => { if (sound?.id === r.id) { pause(); sound = null; } kara.recordRemove(r.id); } }, icon('x')));
      return el('li', {}, head, ...(open === r.id ? [details(r)] : []));
    }));
  }
  return { show(next, defaults) { if (defaults && !open) set = { ...set, ...defaults }; list = next; draw(); }, stop: pause };
}
