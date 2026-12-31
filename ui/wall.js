// Video nền của màn hình chờ, luôn tắt tiếng. Có bài hát thì dừng, hết bài thì phát tiếp từ chỗ cũ.
// Bình thường phát đoạn đã tải về máy (lib/backdrop.js). Chỉ khi không tải được mới phát thẳng từ YouTube.
export function createWall(box, loadApi, tell = () => {}) {
  let id = '', src = null, player = null, film = null, ready = false, wanted = false, timer = null;
  const shown = (on, after = 0) => { clearTimeout(timer); if (on) timer = setTimeout(() => box.classList.add('on'), after); else box.classList.remove('on'); };
  function drop() { shown(false); player?.destroy(); player = null; ready = false; if (film) { film.pause(); film.removeAttribute('src'); film.load(); film = null; } box.replaceChildren(); }

  function makeFilm() {
    film = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'auto', disablePictureInPicture: true, src });
    const mine = film;
    film.onplaying = () => { if (mine === film && wanted) { shown(true); tell({ ok: true, local: true }); } };
    film.onerror = () => { if (mine !== film) return; tell({ ok: false, local: true, code: mine.error?.code }); src = false; drop(); follow(); };
    box.replaceChildren(film);
  }

  async function makeOnline() {
    const mine = id;
    try { await loadApi(); } catch (e) { tell({ ok: false, message: e.message }); setTimeout(() => { if (wanted && src === false && !player && mine === id) makeOnline(); }, 30000); return; }
    if (player || mine !== id || !id || src !== false) return;
    const hole = document.createElement('div');
    box.replaceChildren(hole);
    player = new YT.Player(hole, {
      width: '100%', height: '100%', videoId: id,
      playerVars: { autoplay: 1, mute: 1, controls: 0, loop: 1, playlist: id, playsinline: 1, rel: 0, disablekb: 1, fs: 0, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: (e) => { ready = true; e.target.mute(); follow(); },
        onStateChange: (e) => {
          if (e.data === 1) { e.target.mute(); if (wanted) { shown(true, 3500); tell({ ok: true, time: e.target.getCurrentTime() }); } else e.target.pauseVideo(); } // chờ tên video và nút của YouTube ẩn đi rồi mới hiện
          else shown(false); // đang dừng hay đang chờ mạng thì YouTube hiện tên kênh và các nút, nên giấu cả khung
          if (e.data === 0 && wanted) { e.target.seekTo(0, true); e.target.playVideo(); }
        },
        onError: (e) => { tell({ ok: false, code: e.data }); drop(); }, // video không cho phát ở ngoài thì để nền thường
      },
    });
  }

  function follow() {
    if (src) {
      if (!film) { if (!wanted) return; makeFilm(); }
      if (wanted) film.play().catch(() => {}); else { shown(false); film.pause(); }
      return;
    }
    if (wanted && id && src === false && !player) return makeOnline();
    if (!ready) return;
    if (wanted) player.playVideo(); else { shown(false); player.pauseVideo(); }
  }
  const online = () => ({ state: player?.getPlayerState?.() ?? null, time: player?.getCurrentTime?.() ?? 0, muted: player?.isMuted?.() ?? null, quality: player?.getPlaybackQuality?.() ?? null, levels: player?.getAvailableQualityLevels?.() ?? [], loaded: player?.getVideoLoadedFraction?.() ?? 0, long: player?.getDuration?.() ?? 0 });
  const local = () => ({ state: film.paused ? 2 : film.readyState > 2 ? 1 : 3, time: film.currentTime, muted: film.muted, quality: `${film.videoWidth}x${film.videoHeight}`, levels: [], loaded: 1, long: film.duration || 0 });
  return {
    // file: địa chỉ đoạn đã tải. null: đang tải, cứ để nền thường. false: không tải được, phát thẳng từ YouTube.
    set(next, file = false) { if (next === id && file === src) return; drop(); id = next; src = file; follow(); },
    show(on) { if (on === wanted) return; wanted = on; follow(); },
    test: () => ({ id, src, wanted, ready: !!film || ready, shown: box.classList.contains('on'), ...(film ? local() : online()) }),
  };
}
