// Đo video nền ngay trên màn hình ngoài đang cắm (TV, máy chiếu), cần YouTube thật. Chạy bằng --selftest-7.
// So đoạn đã tải về với phát thẳng từ YouTube, có và không có khung xem lại ở bảng điều khiển.
const { app, screen } = require('electron');
const { execFile } = require('child_process');
// Phần trăm GPU của từng loại việc, chỉ tính các tiến trình của phần mềm.
const gpuLoad = () => new Promise((ok) => {
  if (process.platform !== 'win32') return ok(null);
  execFile('powershell', ['-NoProfile', '-Command', "(Get-Counter '\\GPU Engine(*)\\Utilization Percentage' -SampleInterval 5 -MaxSamples 1).CounterSamples | Where-Object CookedValue -gt 0.5 | ForEach-Object { $_.InstanceName + '|' + $_.CookedValue }"], { windowsHide: true, timeout: 30000 }, (_e, out) => {
    const mine = new Set(app.getAppMetrics().map((m) => m.pid)), sum = {};
    for (const l of String(out || '').split(/\r?\n/)) { const m = /pid_(\d+)_.*phys_(\d+)_.*engtype_([^|]+)\|([\d.,]+)/.exec(l); if (!m) continue; const k = `${mine.has(+m[1]) ? '' : 'khác '}${m[3]} (${m[2]})`; sum[k] = Math.round((sum[k] || 0) + parseFloat(m[4].replace(',', '.'))); }
    ok(sum);
  });
});
// Chạy trong trang có thẻ video: đếm hình thật sự được đưa lên màn hình trong 15 giây.
const COUNT = `new Promise((ok) => {
  const v = document.querySelector('#wall.on video') || document.querySelector('video'); if (!v) return ok(null);
  const q0 = v.getVideoPlaybackQuality(), t0 = v.currentTime, from = performance.now(), gaps = []; let last = 0, shown = 0, p0 = null;
  const step = (_n, m) => { p0 ??= m.presentedFrames; shown = m.presentedFrames - p0; if (last) gaps.push(m.expectedDisplayTime - last); last = m.expectedDisplayTime; if (performance.now() - from < 15000) v.requestVideoFrameCallback(step); };
  v.requestVideoFrameCallback(step);
  setTimeout(() => { const q = v.getVideoPlaybackQuality(), s = (performance.now() - from) / 1000, sorted = [...gaps].sort((a, b) => a - b), mid = sorted[sorted.length >> 1] || 0;
    ok({ size: v.videoWidth + 'x' + v.videoHeight, frames: q.totalVideoFrames - q0.totalVideoFrames, dropped: q.droppedVideoFrames - q0.droppedVideoFrames, perSecond: +(shown / s).toFixed(1), ran: +(v.currentTime - t0).toFixed(1), midGap: Math.round(mid), longestGap: Math.round(sorted.at(-1) || 0), late: gaps.filter((g) => g > mid * 1.7).length }); }, 15500);
})`;
const RAF = `new Promise((ok) => { let n = 0; const from = performance.now(); (function tick() { n++; const s = (performance.now() - from) / 1000; if (s > 12) ok(+(n / s).toFixed(1)); else requestAnimationFrame(tick); })(); })`;
module.exports = async function run(k) {
  const { stage, control, results, wait, toStage, settings, setMode, backdrop, server, state, act, status, strain } = k, t = results.tests, onStage = (code) => stage.webContents.executeJavaScript(code);
  const until = async (fn, ms) => { const from = Date.now(); while (Date.now() - from < ms) { if (await fn()) return +((Date.now() - from) / 1000).toFixed(1) || 0.1; await wait(200); } return false; };
  const wall = () => onStage('__test.wall()'), rows = t.wallTv = { displays: screen.getAllDisplays().map((d) => ({ label: d.label, size: d.size, scale: d.scaleFactor, hz: d.displayFrequency })), rows: [] };
  stage.webContents.setAudioMuted(true);
  await setMode('extend');
  rows.stage = { ...await onStage('({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })'), external: state.stageDisplay !== null };
  const id = settings.wall, only = (process.argv.find((a) => a.startsWith('--selftest-chi=')) || '').slice(15);
  // --selftest-bai=<mã video>: đo lúc đang hát bài đó, với nhiều cỡ và nhịp của khung xem lại.
  const songId = (process.argv.find((a) => a.startsWith('--selftest-bai=')) || '').slice(15);
  if (songId) {
    act({ name: 'add', song: { type: 'youtube', id: songId, title: 'Bài để đo', channel: '', duration: 0 }, by: '' });
    rows.playing = await until(() => state.now?.id === songId && status().state === 'playing' && status().time > 8, 180000);
    // Giả như màn chiếu bỏ nhiều hình: việc ngầm phải nhường, khung xem lại tự phát file bài đúng giờ với màn chiếu, mượt đủ lâu thì bài sau trở lại như cũ.
    const real = strain.mode(), l = rows.light = { screen: real }; strain.begin(real || 'màn hình thử@60'); await wait(5500); for (let i = 0; i < 3; i++) strain.sample({ frames: 60, dropped: 40 });
    const mirror = () => control.webContents.executeJavaScript(`(() => { const v = document.getElementById('mirror'); return { how: __test.mirroring(), copy: !v.srcObject && !!v.src, seen: !v.hidden, time: v.currentTime, muted: v.muted, size: v.videoWidth }; })()`), filter = () => onStage('document.getElementById("file").style.filter');
    Object.assign(l, { easy: strain.easy(), on: state.light, filter: await filter(), after: await until(async () => { const m = await mirror(); return m.copy && m.seen; }, 8000) }); await wait(3000);
    const [m, at] = await Promise.all([mirror(), onStage('document.getElementById("file").currentTime')]); Object.assign(l, m, { off: +(m.time - at).toFixed(2) });
    // Mượt liền 15 phút thì bài sau trở lại như thường.
    strain.sample({ frames: 54000, dropped: 0, seconds: 900 }); l.held = strain.easy(); strain.begin(strain.mode());
    l.back = await until(async () => { const x = await mirror(); return !x.copy && x.seen; }, 8000); l.clean = !await filter() && !state.light;
    // TV chỉ đổi tần số quét thì Windows không báo, phần mềm phải tự nhận ra.
    if (real) { strain.begin('1x1@1'); l.noticed = await until(() => strain.mode() === real, 5000); }
    l.ok = l.easy && l.held && !!l.on && !!l.filter && !!l.after && l.muted && Math.abs(l.off) < 0.4 && !!l.back && l.clean && (!real || !!l.noticed); console.log(JSON.stringify(l));
    if (process.argv.includes('--selftest-nhe')) { t.ok = l.ok; results.finished = new Date().toISOString(); k.save(); return t.ok; }
    for (const [w, h, fps] of [[1280, 720, 30], [0, 0, 0], [640, 360, 30], [640, 360, 15], [640, 360, 10], [320, 180, 10], [1280, 720, 30]]) {
      const r = { name: fps ? `Đang hát, khung ${w}x${h} ${fps} hình` : 'Đang hát, không khung xem lại' }; rows.rows.push(r);
      await control.webContents.executeJavaScript(fps ? `__test.mirror(true, { maxWidth: ${w}, maxHeight: ${h}, maxFrameRate: ${fps} })` : '__test.mirror(false)'); await wait(4000);
      const [count, raf, gpu] = await Promise.all([onStage(COUNT), onStage(RAF), gpuLoad()]);
      Object.assign(r, count, { screenFps: raf, gpu }); k.save(); console.log(JSON.stringify(r));
    }
    t.ok = !!rows.playing; results.finished = new Date().toISOString(); k.save(); return t.ok;
  }
  backdrop.want(id);
  rows.download = await until(() => backdrop.file() !== null, 15 * 60 * 1000); rows.file = !!backdrop.file();
  const src = backdrop.file() ? server.addMedia(backdrop.file()) : false;
  for (const [name, file, mirror] of [['Đoạn đã tải', src, true], ['Đoạn đã tải, không khung xem lại', src, false], ['YouTube', false, true], ['YouTube, không khung xem lại', false, false]]) {
    if (only && !name.startsWith(only)) continue;
    const r = { name }; rows.rows.push(r);
    toStage({ name: 'wall', id: '', src: null }); await control.webContents.executeJavaScript(`__test.mirror(${mirror})`); await wait(600);
    toStage({ name: 'wall', id, src: file }); toStage({ name: 'idle', turn: 0 });
    r.shown = await until(async () => (await wall()).shown, 40000); await wait(8000);
    const frame = file ? stage.webContents.mainFrame : stage.webContents.mainFrame.framesInSubtree.find((f) => /youtube/.test(f.url));
    app.getAppMetrics();
    const [count, raf, gpu] = await Promise.all([frame?.executeJavaScript(COUNT).catch((e) => ({ message: e.message })), onStage(RAF), gpuLoad()]);
    Object.assign(r, count, { screenFps: raf, gpu, quality: (await wall()).quality, cpu: app.getAppMetrics().map((m) => `${m.type}${m.name ? ' ' + m.name : ''} ${m.cpu.percentCPUUsage.toFixed(0)}`).filter((x) => !/ 0$/.test(x)).join(', ') });
    k.save(); console.log(JSON.stringify(r));
  }
  const now = rows.rows[0]; results.finished = new Date().toISOString(); t.ok = !!now.shown && rows.file && now.dropped <= now.frames * 0.02; k.save(); console.log(JSON.stringify(rows, null, 1));
  return t.ok;
};
