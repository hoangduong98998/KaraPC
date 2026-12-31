// Thanh nốt: các nốt ca sĩ gốc hát chạy từ phải sang trái, giọng người hát vẽ đè lên. Nốt hát trúng thì đổi màu vàng.
const BACK = 2.2, AHEAD = 4.8, LATE = 0.15; // giây nhìn lại, giây nhìn trước, và độ trễ thường gặp của micro
const WIDE = { de: 1.1, vua: 0.8, kho: 0.55 };

export function createLane(canvas, clock, tint = () => '#dfe5ff') {
  const g = canvas.getContext('2d');
  let notes = [], low = 48, high = 72, trail = [], hits = [], on = false, enabled = true, level = 'vua';
  function set(list) {
    const old = new Map(notes.map((n, i) => [n[0].toFixed(1), hits[i]])); // nốt tới dần từng đợt: nốt đã hát trúng vẫn giữ màu vàng
    notes = list || []; if (!notes.length) trail = []; hits = notes.map((n) => old.get(n[0].toFixed(1)) || 0);
    const pitch = notes.map((n) => n[2]).sort((a, b) => a - b), at = (q) => pitch[Math.floor((pitch.length - 1) * q)] ?? 60;
    low = at(0.03) - 2.5; high = Math.max(at(0.97) + 2.5, low + 10);
    show();
  }
  function show() {
    const want = enabled && notes.length > 0;
    canvas.hidden = !want;
    if (want && !on) { on = true; requestAnimationFrame(draw); } else on = want;
  }
  // Giọng người hát, đã đưa về cùng quãng tám với nốt đang cần hát để dễ nhìn.
  function sing({ t, midi }) {
    t -= LATE;
    if (trail.length && t < trail.at(-1)[0] - 0.5) { trail = []; hits = hits.map((h, i) => (notes[i][0] < t ? h : 0)); }
    if (midi !== null) {
      let i = notes.findIndex((n) => n[0] + n[1] > t);
      const near = notes[i] || notes.at(-1), inside = i >= 0 && t >= near[0];
      if (near) midi -= 12 * Math.round((midi - near[2]) / 12);
      if (inside && Math.abs(midi - near[2]) < WIDE[level]) hits[i] += 0.04;
    }
    trail.push([t, midi]);
    while (trail.length && trail[0][0] < t - BACK - 1) trail.shift();
  }
  function draw() {
    if (!on) return;
    requestAnimationFrame(draw);
    const real = Math.min(devicePixelRatio, 1920 / innerWidth), w = Math.round(canvas.clientWidth * real), h = Math.round(canvas.clientHeight * real); // TV 4K cũng chỉ vẽ ở cỡ Full HD
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    g.clearRect(0, 0, w, h);
    const now = clock(), x = (t) => ((t - now + BACK) / (BACK + AHEAD)) * w, y = (m) => h - ((Math.max(low, Math.min(high, m)) - low) / (high - low)) * (h - 14 * real) - 7 * real;
    const seen = notes.some((n) => n[0] < now + AHEAD && n[0] + n[1] > now - BACK);
    canvas.style.opacity = seen ? 1 : 0; // đoạn nhạc dạo thì ẩn đi
    if (!seen) return;
    const thick = Math.max(5, h * 0.075);
    g.lineCap = 'round'; g.lineWidth = thick;
    notes.forEach(([t, long, midi], i) => {
      if (t > now + AHEAD || t + long < now - BACK) return;
      g.strokeStyle = hits[i] > Math.min(long, 1.5) * 0.35 ? '#ffd166' : t + long < now - 0.4 ? '#7c86ad' : tint(t + 0.05);
      g.beginPath(); g.moveTo(x(t) + thick / 2, y(midi)); g.lineTo(Math.max(x(t + long) - thick / 2, x(t) + thick / 2 + 1), y(midi)); g.stroke();
    });
    g.fillStyle = '#ffffff66'; g.fillRect(x(now) - 1, 0, 2, h);
    g.strokeStyle = '#5ee0a0'; g.lineWidth = Math.max(3, h * 0.03); g.lineJoin = 'round'; g.beginPath();
    let last = null;
    for (const [t, m] of trail) { if (m === null) { last = null; continue; } if (last !== null && Math.abs(m - last) < 3) g.lineTo(x(t), y(m)); else { g.moveTo(x(t), y(m)); g.lineTo(x(t) + 1, y(m)); } last = m; }
    g.stroke();
  }
  return { set, sing, options(o) { enabled = o.lane !== false; level = WIDE[o.level] ? o.level : 'vua'; show(); }, test: () => ({ notes: notes.length, trail: trail.length, hits: hits.filter((x) => x > 0).length, shown: !canvas.hidden }) };
}
