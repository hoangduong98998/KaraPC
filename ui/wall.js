// Video nền của màn hình chờ: phát trực tuyến từ YouTube, luôn tắt tiếng. Có bài hát thì dừng, hết bài thì phát tiếp từ chỗ cũ.
export function createWall(box, loadApi, tell = () => {}) {
  let id = '', player = null, ready = false, wanted = false, timer = null;
  const shown = (on) => { clearTimeout(timer); if (on) timer = setTimeout(() => box.classList.add('on'), 3500); else box.classList.remove('on'); }; // chờ tên video và nút của YouTube ẩn đi rồi mới hiện
  function drop() { shown(false); player?.destroy(); player = null; ready = false; box.replaceChildren(); }
  async function make() {
    const mine = id;
    try { await loadApi(); } catch (e) { tell({ ok: false, message: e.message }); setTimeout(() => { if (wanted && !player && mine === id) make(); }, 30000); return; }
    if (player || mine !== id || !id) return;
    const hole = document.createElement('div');
    box.replaceChildren(hole);
    player = new YT.Player(hole, {
      width: '100%', height: '100%', videoId: id,
      playerVars: { autoplay: 1, mute: 1, controls: 0, loop: 1, playlist: id, playsinline: 1, rel: 0, disablekb: 1, fs: 0, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: (e) => { ready = true; e.target.mute(); follow(); },
        onStateChange: (e) => {
          if (e.data === 1) { e.target.mute(); if (wanted) { shown(true); tell({ ok: true, time: e.target.getCurrentTime() }); } else e.target.pauseVideo(); }
          if (e.data === 0 && wanted) { e.target.seekTo(0, true); e.target.playVideo(); }
        },
        onError: (e) => { tell({ ok: false, code: e.data }); drop(); }, // video không cho phát ở ngoài thì để nền thường
      },
    });
  }
  function follow() {
    if (wanted && id && !player) return make();
    if (!ready) return;
    if (wanted) player.playVideo(); else { shown(false); player.pauseVideo(); }
  }
  return {
    set(next) { if (next === id) return; drop(); id = next; follow(); },
    show(on) { if (on === wanted) return; wanted = on; follow(); },
    test: () => ({ id, wanted, ready, shown: box.classList.contains('on'), state: player?.getPlayerState?.() ?? null, time: player?.getCurrentTime?.() ?? 0, muted: player?.isMuted?.() ?? null, quality: player?.getPlaybackQuality?.() ?? null, levels: player?.getAvailableQualityLevels?.() ?? [], loaded: player?.getVideoLoadedFraction?.() ?? 0, long: player?.getDuration?.() ?? 0 }),
  };
}
