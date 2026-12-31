// Hiệu ứng hình và tiếng cổ vũ. Tiếng được tạo bằng mã nên không cần file âm thanh có bản quyền.
const COLORS = ['#ffd166', '#ef476f', '#06d6a0', '#4cc9f0', '#f78c6b', '#ffffff'];
const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);

export function createEffects(canvas) {
  const g = canvas.getContext('2d');
  let bits = [], running = false, last = 0, later = [];

  // ---------- Hình ----------
  // Vẽ nét nhất là Full HD. Màn hình to hơn 2560 điểm ảnh thì card đồ họa đã phải làm nhiều việc rồi, nên chỉ vẽ 1280 điểm: đo trên TV 4K với card Intel, vẽ Full HD làm video khựng cả giây.
  function fit() {
    const real = canvas.clientWidth * devicePixelRatio, r = Math.min(real, real > 2560 ? 1280 : 1920) / canvas.clientWidth, w = Math.round(canvas.clientWidth * r), h = Math.round(canvas.clientHeight * r);
    if (canvas.clientWidth && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
  }
  const seen = (on) => { canvas.style.visibility = on ? 'visible' : 'hidden'; }; seen(false); // không có gì để vẽ thì bỏ hẳn lớp này, đỡ cho card đồ họa một lớp trong suốt phủ kín màn hình
  function start() { if (!running) { running = true; seen(true); last = performance.now(); requestAnimationFrame(step); } }
  function step(t) {
    const dt = Math.min(0.05, (t - last) / 1000), w = canvas.width, h = canvas.height;
    last = t;
    g.clearRect(0, 0, w, h);
    for (const b of bits) {
      b.life -= dt;
      if (b.life <= 0) { b.end?.(b); continue; }
      b.vy += (b.g ?? 1.1) * h * dt; b.vx *= 1 - (b.drag ?? 0.9) * dt; b.vy *= 1 - (b.drag ?? 0) * dt;
      b.x += b.vx * dt; b.y += (b.fall ? Math.min(b.vy, h * b.fall) : b.vy) * dt; b.a += (b.va || 0) * dt;
      g.globalAlpha = Math.max(0, Math.min(1, b.life / (b.fade || 1)));
      b.draw(b);
    }
    g.globalAlpha = 1;
    bits = bits.filter((b) => b.life > 0 && b.y < h * 1.15);
    if (bits.length) requestAnimationFrame(step); else { running = false; g.clearRect(0, 0, w, h); seen(false); }
  }
  const add = (list) => { fit(); if (bits.length < 1500) bits.push(...list); start(); };

  const paper = (b) => { g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 4, b.s, (b.s / 2) * Math.abs(Math.cos(b.a * 1.7)) + 1); g.restore(); };
  const dot = (b) => { g.strokeStyle = b.c; g.lineWidth = b.s; g.lineCap = 'round'; g.beginPath(); g.moveTo(b.x - b.vx * 0.045, b.y - b.vy * 0.045); g.lineTo(b.x, b.y); g.stroke(); };
  const heart = (b) => {
    const s = b.s, x = b.x + Math.sin(b.life * 3 + b.a) * s * 0.4;
    g.fillStyle = b.c; g.beginPath(); g.moveTo(x, b.y + s * 0.35);
    g.bezierCurveTo(x - s * 0.9, b.y - s * 0.25, x - s * 0.35, b.y - s * 0.75, x, b.y - s * 0.3);
    g.bezierCurveTo(x + s * 0.35, b.y - s * 0.75, x + s * 0.9, b.y - s * 0.25, x, b.y + s * 0.35); g.fill();
  };
  const petal = (b) => { g.save(); g.translate(b.x + Math.sin(b.life * 1.3 + b.a) * b.s, b.y); g.rotate(b.a); g.scale(1, 0.55 + 0.4 * Math.abs(Math.cos(b.a * 1.3))); g.fillStyle = b.c; g.beginPath(); g.moveTo(0, b.s * 0.6); g.bezierCurveTo(-b.s * 0.75, 0, -b.s * 0.35, -b.s * 0.7, 0, -b.s * 0.45); g.bezierCurveTo(b.s * 0.35, -b.s * 0.7, b.s * 0.75, 0, 0, b.s * 0.6); g.fill(); g.restore(); };
  const flake = (b) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(b.x + Math.sin(b.life * 0.9 + b.a) * b.s * 3, b.y, b.s, 0, 6.283); g.fill(); };
  const balloon = (b) => {
    const s = b.s, x = b.x + Math.sin(b.life * 1.4 + b.a) * s * 0.35;
    g.strokeStyle = 'rgb(255 255 255 / .55)'; g.lineWidth = Math.max(1, s * 0.03); g.beginPath(); g.moveTo(x, b.y + s * 0.6); g.quadraticCurveTo(x - s * 0.18, b.y + s * 1.05, x + s * 0.05, b.y + s * 1.5); g.stroke();
    g.fillStyle = b.c; g.beginPath(); g.ellipse(x, b.y, s * 0.46, s * 0.57, 0, 0, 6.283); g.fill(); g.beginPath(); g.moveTo(x - s * 0.07, b.y + s * 0.66); g.lineTo(x + s * 0.07, b.y + s * 0.66); g.lineTo(x, b.y + s * 0.54); g.fill();
    g.fillStyle = 'rgb(255 255 255 / .35)'; g.beginPath(); g.ellipse(x - s * 0.17, b.y - s * 0.24, s * 0.08, s * 0.15, 0.5, 0, 6.283); g.fill();
  };
  const letter = (b) => { g.font = `${b.s}px "Segoe UI Emoji", "Noto Color Emoji", sans-serif`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(b.text, b.x + Math.sin(b.life * 2.5 + b.a) * b.s * 0.35, b.y); };

  const VISUAL = {
    confetti() {
      fit(); const w = canvas.width, h = canvas.height;
      add(Array.from({ length: 220 }, (_, i) => { const left = i % 2 === 0; return { x: left ? 0 : w, y: h * 0.9, vx: (left ? 1 : -1) * rnd(0.95, 0.2) * w * 0.9, vy: -rnd(1.4, 0.6) * h * 1.3, s: rnd(0.018, 0.008) * w, a: rnd(6), va: rnd(6, -6), c: COLORS[i % 6], life: 4, fall: 0.45, draw: paper }; }));
    },
    fireworks(shots = 7) {
      fit();
      for (let n = 0; n < shots; n++) later.push(setTimeout(() => {
        fit(); const w = canvas.width, h = canvas.height, x = rnd(0.85, 0.15) * w, top = rnd(0.4, 0.15) * h, c = COLORS[n % 5];
        // Đạn bay lên rồi nổ thành chùm.
        add([{ x, y: h, vx: 0, vy: -(h - top) / 0.7, g: 0, drag: 0, s: w * 0.004, a: 0, c: '#fff', life: 0.7, draw: dot, end: (b) => {
          bits.push(...Array.from({ length: 90 }, (_, i) => { const a = (i / 90) * 6.283, v = rnd(1, 0.35) * w * 0.2; return { x: b.x, y: b.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.12, drag: 1.4, s: w * 0.0028, a: 0, c: i % 6 ? c : '#fff', life: rnd(1.7, 1.1), fade: 0.8, draw: dot }; }));
        } }]);
      }, n * 420));
    },
    hearts() {
      fit(); const w = canvas.width, h = canvas.height;
      add(Array.from({ length: 36 }, (_, i) => ({ x: rnd(0.96, 0.04) * w, y: h * rnd(1.12, 1.02), vx: 0, vy: -rnd(0.34, 0.2) * h, g: 0, drag: 0, s: rnd(0.045, 0.018) * w, a: rnd(6), c: ['#ff4d6d', '#ff758f', '#ff8fa3', '#c9184a'][i % 4], life: rnd(4.6, 2.8), draw: heart })));
    },
    balloons() {
      fit(); const w = canvas.width, h = canvas.height;
      add(Array.from({ length: 26 }, (_, i) => ({ x: rnd(0.97, 0.03) * w, y: h * rnd(1.14, 1.06), vx: 0, vy: -rnd(0.3, 0.17) * h, g: 0, drag: 0, s: rnd(0.085, 0.045) * w, a: rnd(6), c: ['#ef476f', '#ffd166', '#06d6a0', '#4cc9f0', '#9b5de5', '#f78c6b'][i % 6], life: 7, draw: balloon })));
    },
  };
  // Không khí ngày lễ trên màn hình chờ: thả lác đác, và dọn ngay khi vào bài.
  const AIR = {
    tet: (w, h) => ({ x: rnd(1.02) * w, y: -0.03 * h, vx: -rnd(0.03) * w, vy: 0, g: 0.05, fall: rnd(0.1, 0.06), drag: 0, s: rnd(0.0135, 0.008) * w, a: rnd(6), va: rnd(1.4, -1.4), c: ['#ffd23f', '#ff9db8', '#ffc2d3', '#ffe27a'][Math.floor(rnd(4))], life: 14, draw: petal }),
    noel: (w, h) => ({ x: rnd(1) * w, y: -0.02 * h, vx: 0, vy: 0, g: 0.05, fall: rnd(0.12, 0.06), drag: 0, s: rnd(0.0038, 0.0014) * w, a: rnd(6), life: 15, draw: flake }),
    'sinh-nhat': (w, h) => ({ x: rnd(0.62, 0.03) * w, /* không bay qua mã QR ở bên phải */ y: 1.1 * h, vx: 0, vy: -rnd(0.13, 0.08) * h, g: 0, drag: 0, s: rnd(0.055, 0.03) * w, a: rnd(6), c: COLORS[Math.floor(rnd(5))], life: 14, draw: balloon }),
  };
  let airing = '', airTimer = null;
  function air(name) {
    if (name === airing) return;
    airing = name; clearInterval(airTimer);
    bits = bits.filter((b) => !b.air);
    if (!AIR[name]) return;
    const drop = () => { fit(); if (canvas.width && bits.length < 300) add([{ ...AIR[name](canvas.width, canvas.height), air: true }]); };
    airTimer = setInterval(drop, { tet: 420, noel: 170, 'sinh-nhat': 1100 }[name]); drop();
  }
  function emoji(text) {
    fit(); const w = canvas.width, h = canvas.height, left = Math.random() < 0.5;
    // Bay từ giữa màn hình lên, không đi qua lời bài hát ở phía dưới.
    add([{ text, x: (left ? rnd(0.13, 0.04) : rnd(0.96, 0.87)) * w, y: h * rnd(0.66, 0.58), vx: 0, vy: -h * rnd(0.19, 0.14), g: 0, drag: 0, s: w * rnd(0.05, 0.036), a: rnd(6), life: 3.2, draw: letter }]);
  }

  // ---------- Tiếng ----------
  let ctx = null, out = null, volume = 0.8, sink = '';
  const clips = {};
  function open() {
    if (!ctx) {
      ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = volume;
      const guard = ctx.createDynamicsCompressor(), after = ctx.createGain(); // chặn tiếng vượt mức làm rè loa
      guard.threshold.value = -8; guard.knee.value = 4; guard.ratio.value = 20; guard.attack.value = 0.002; guard.release.value = 0.15;
      after.gain.value = 0.62; // bộ chặn tự tăng tiếng lên chừng này, nên hạ lại
      out.connect(guard).connect(after).connect(ctx.destination);
      if (sink) ctx.setSinkId(sink).catch(() => {});
    }
    ctx.resume();
    return ctx.currentTime + 0.02;
  }
  const env = (at, points) => { const n = ctx.createGain(); n.gain.setValueAtTime(0, at); for (const [t, v] of points) n.gain.linearRampToValueAtTime(v, at + t); n.connect(out); return n; };
  function tone(at, len, type, freqs, points, filter) {
    const o = ctx.createOscillator(), n = env(at, points);
    o.type = type;
    o.frequency.setValueAtTime(freqs[0][1], at);
    for (const [t, f] of freqs) o.frequency.linearRampToValueAtTime(f, at + t);
    if (filter) { const q = ctx.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = filter; o.connect(q).connect(n); } else o.connect(n);
    o.start(at); o.stop(at + len);
    return o;
  }
  function noise(at, len, type, freq, q, points) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    if (!clips.noise) { clips.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = clips.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd(1, -1); }
    s.buffer = clips.noise; s.loop = true;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(env(at, points));
    s.start(at, rnd(1)); s.stop(at + len);
  }
  // Tiếng đám đông là tiếng thu thật (nguồn ghi trong LICENSES.txt). Mỗi lớp: file, độ to, lệch trái phải, bắt đầu từ giây nào.
  const CROWD = {
    applause: { seconds: 4.2, layers: [['vo-tay', 0.62, -0.7, 0], ['vo-tay', 0.62, 0.7, 0.7]] },
    cheer: { seconds: 4.6, layers: [['ho-reo', 0.46, -0.2, 0.1], ['khan-gia', 0.3, 0.5, 0]] },
  };
  const files = {}, playing = {};
  const recording = (name) => (files[name] ??= fetch(new URL(`./tieng/${name}.wav`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); }));
  for (const { layers } of Object.values(CROWD)) for (const [name] of layers) recording(name).catch(() => { delete files[name]; }); // đọc sẵn để bấm là có tiếng
  async function crowd(kind) {
    open();
    const { seconds, layers } = CROWD[kind], ready = await Promise.all(layers.map(async ([name]) => (clips[name] ??= await ctx.decodeAudioData((await recording(name)).slice(0)))));
    const at = open(), n = ctx.createGain(), old = playing[kind];
    if (old) { old.gain.cancelScheduledValues(at); old.gain.setTargetAtTime(0, at, 0.08); } // bấm liên tiếp thì tiếng trước nhỏ dần, không chồng lên nhau
    playing[kind] = n;
    n.gain.setValueAtTime(0, at); n.gain.linearRampToValueAtTime(1, at + 0.06); n.gain.setValueAtTime(1, at + seconds - 1.6); n.gain.linearRampToValueAtTime(0, at + seconds);
    n.connect(out);
    layers.forEach(([, gain, pan, from], i) => {
      const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
      s.buffer = ready[i]; g.gain.value = gain; p.pan.value = pan;
      s.connect(g).connect(p).connect(n); s.start(at, from, seconds);
    });
  }

  const SOUND = {
    applause: () => crowd('applause').catch(() => {}),
    cheer: () => crowd('cheer').catch(() => {}),
    whistle() {
      const at = open();
      for (const [d, len, f] of [[0, 0.22, [[0, 1500], [0.2, 2700]]], [0.3, 0.75, [[0, 1700], [0.25, 2900], [0.72, 1500]]]]) {
        tone(at + d, len, 'sine', f, [[0.03, 0.22], [len - 0.06, 0.2], [len, 0]]);
        noise(at + d, len, 'bandpass', 2600, 3, [[0.03, 0.05], [len, 0]]);
      }
    },
    drum() { // "ba đùm chát"
      const at = open();
      for (const [d, f] of [[0, 190], [0.17, 150]]) { tone(at + d, 0.25, 'sine', [[0, f * 1.6], [0.05, f], [0.25, f * 0.7]], [[0.005, 0.8], [0.25, 0]]); noise(at + d, 0.12, 'bandpass', 900, 1, [[0.003, 0.3], [0.12, 0]]); }
      tone(at + 0.42, 0.3, 'sine', [[0, 130], [0.08, 60], [0.3, 45]], [[0.005, 0.9], [0.3, 0]]);
      noise(at + 0.42, 1.4, 'highpass', 5200, 0.7, [[0.004, 0.42], [0.25, 0.16], [1.4, 0]]);
    },
    roll(seconds = 2) { // trống dồn lúc điểm đang chạy
      const at = open();
      for (let t = 0; t < seconds; t += 0.055) noise(at + t, 0.07, 'bandpass', 1500, 0.8, [[0.003, 0.05 + 0.18 * (t / seconds)], [0.065, 0]]);
      noise(at + seconds, 1.6, 'highpass', 5000, 0.7, [[0.004, 0.4], [0.3, 0.15], [1.6, 0]]);
      tone(at + seconds, 0.35, 'sine', [[0, 120], [0.08, 58], [0.35, 45]], [[0.005, 0.9], [0.35, 0]]);
    },
    horn() {
      const at = open();
      for (const [d, len] of [[0, 0.16], [0.22, 0.16], [0.44, 0.8]]) for (const f of [466, 587, 702]) for (const c of [0.996, 1.004]) tone(at + d, len, 'sawtooth', [[0, f * c * 0.97], [0.03, f * c], [len, f * c * (len > 0.5 ? 0.97 : 1)]], [[0.015, 0.07], [len - 0.05, 0.065], [len, 0]], 3400);
    },
    trombone() { // chê vui: bốn nốt đi xuống, nốt cuối rung
      const at = open();
      [[0, 0.32, 311], [0.36, 0.32, 294], [0.72, 0.32, 277], [1.08, 1.3, 262]].forEach(([d, len, f], i) => {
        const o = tone(at + d, len, 'sawtooth', i < 3 ? [[0, f * 0.96], [0.05, f], [len, f * 0.98]] : [[0, f * 0.97], [0.05, f], [0.5, f], [len, f * 0.86]], [[0.03, 0.26], [len * 0.7, 0.22], [len, 0]], 1100);
        if (i === 3) { const v = ctx.createOscillator(), n = ctx.createGain(); v.frequency.value = 5.5; n.gain.value = 9; v.connect(n).connect(o.frequency); v.start(at + d); v.stop(at + d + len); }
      });
    },
  };
  async function playFile(url) {
    open();
    clips[url] ??= await fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b));
    const at = open(), s = ctx.createBufferSource(); s.buffer = clips[url]; s.connect(out); s.start(at);
  }

  return {
    // visual: false khi đang phát bằng trình phát YouTube, lúc đó chỉ có tiếng.
    play(name, { url, visual = true } = {}) {
      if (name === 'tep') return url && playFile(url).catch(() => {});
      if (SOUND[name]) return SOUND[name]();
      if (VISUAL[name] && visual) VISUAL[name]();
    },
    emoji, air, roll: SOUND.roll,
    speaker(id) { sink = id; ctx?.setSinkId(id).catch(() => {}); },
    // Ăn mừng theo điểm.
    celebrate(score) {
      if (score >= 90) { VISUAL.fireworks(9); SOUND.cheer(); } else if (score >= 75) { VISUAL.confetti(); SOUND.cheer(); } else if (score >= 60) { VISUAL.hearts(); SOUND.applause(); } else SOUND.applause();
    },
    setVolume(v) { volume = v; if (out) out.gain.value = v; },
    stop() { later.forEach(clearTimeout); later = []; bits = []; },
    test: () => ({ ctx, out, bits: bits.length, airing }),
  };
}
