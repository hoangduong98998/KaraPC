// Đo video nền của màn hình chờ ở cỡ 4K, cần YouTube thật. Chạy bằng --selftest-7.
// Màn hình không cần là 4K: khối chiếu được kéo to bằng 3840×2160 điểm ảnh, trình phát YouTube chỉ nhìn cỡ khung để chọn độ nét.
const { app, screen } = require('electron');
module.exports = async function run(k) {
  const { win, stage, results, wait, toStage, settings } = k, t = results.tests, onStage = (code) => stage.webContents.executeJavaScript(code), rows = t.wall4k = { displays: screen.getAllDisplays().map((d) => ({ label: d.label, size: d.size, scale: d.scaleFactor, hz: d.displayFrequency })), rows: [] };
  const until = async (fn, ms) => { const from = Date.now(); while (Date.now() - from < ms) { if (await fn()) return +((Date.now() - from) / 1000).toFixed(1) || 0.1; await wait(200); } return false; };
  try { rows.gpu = (await app.getGPUInfo('basic')).gpuDevice.map((g) => ({ vendor: g.vendorId, device: g.deviceId, active: g.active })); } catch { /* không đọc được thì thôi */ }
  stage.webContents.setAudioMuted(true);
  const id = settings.wall || k.WALL || 'VpGp3TE4Lck', scale = screen.getDisplayMatching(win.getBounds()).scaleFactor, old = stage.getBounds();
  // Đọc thẻ video nằm trong khung của YouTube.
  const video = async () => { for (const f of stage.webContents.mainFrame.framesInSubtree) if (/youtube/.test(f.url)) { try { const r = await f.executeJavaScript(`(() => { const v = document.querySelector('video'); if (!v) return null; const q = v.getVideoPlaybackQuality(); return { w: v.videoWidth, h: v.videoHeight, frames: q.totalVideoFrames, dropped: q.droppedVideoFrames, time: v.currentTime, box: innerWidth + 'x' + innerHeight + '@' + devicePixelRatio, codec: (document.querySelector('#movie_player')?.getStatsForNerds?.() || {}).codecs || '' }; })()`); if (r) return r; } catch { /* khung khác */ } } return null; };
  for (const [name, width, height, widest] of [['4K như bản cũ', 3840, 2160, 99999], ['4K, khung 1920', 3840, 2160, 1920], ['4K, khung 1600', 3840, 2160, 1600], ['4K, khung 1280', 3840, 2160, 1280], ['Full HD', 1920, 1080, 1920]]) {
    const r = { name }; rows.rows.push(r);
    toStage({ name: 'wall', id: '' }); stage.setBounds({ x: 0, y: 0, width: Math.round(width / scale), height: Math.round(height / scale) }); await wait(800); await onStage(`__test.widest(${widest})`); toStage({ name: 'wall', id }); toStage({ name: 'idle', turn: 0 });
    r.shown = await until(async () => (await onStage('__test.wall()')).shown, 40000); await wait(12000);
    const a = await video(); app.getAppMetrics(); const raf = await onStage(`new Promise((ok) => { let n = 0; const from = performance.now(); (function tick() { n++; const s = (performance.now() - from) / 1000; if (s > 15) ok(+(n / s).toFixed(1)); else requestAnimationFrame(tick); })(); })`), b = await video(), w = await onStage('__test.wall()');
    Object.assign(r, { quality: w.quality, levels: w.levels.join(' '), long: Math.round(w.long), screenFps: raf, cpu: app.getAppMetrics().map((m) => `${m.type}${m.name ? ' ' + m.name : ''} ${m.cpu.percentCPUUsage.toFixed(0)}`).filter((x) => !/ 0$/.test(x)).join(', ') });
    if (a && b) Object.assign(r, { size: `${b.w}x${b.h}`, box: b.box, codec: b.codec, fps: +((b.frames - a.frames) / (b.time - a.time)).toFixed(1), dropped: `${b.dropped - a.dropped}/${b.frames - a.frames}`, ran: +(b.time - a.time).toFixed(1) });
  }
  stage.setBounds(old); await onStage('__test.widest(1920)');
  const now = rows.rows[1]; results.finished = new Date().toISOString(); t.ok = !!now.shown && parseInt(now.size?.split('x')[1], 10) <= 1080; k.save(); console.log(JSON.stringify(rows, null, 1));
  return t.ok;
};
