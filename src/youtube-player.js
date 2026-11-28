let apiPromise;
let playerSequence = 0;

export function loadYouTubeIframeApi({ windowObject = globalThis.window, documentObject = globalThis.document } = {}) {
  if (!windowObject || !documentObject) return Promise.reject(new Error('YouTube playback requires a browser.'));
  if (windowObject.YT?.Player) return Promise.resolve(windowObject.YT);
  if (apiPromise) return apiPromise;

  apiPromise = new Promise((resolve, reject) => {
    const previousCallback = windowObject.onYouTubeIframeAPIReady;
    windowObject.onYouTubeIframeAPIReady = () => {
      previousCallback?.();
      if (windowObject.YT?.Player) resolve(windowObject.YT);
      else reject(new Error('The YouTube player API did not initialize.'));
    };
    let script = documentObject.querySelector('script[data-youtube-iframe-api]');
    if (!script) {
      script = documentObject.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.dataset.youtubeIframeApi = 'true';
      script.onerror = () => reject(new Error('Could not load the YouTube player API.'));
      documentObject.head.append(script);
    }
  }).catch((error) => {
    apiPromise = undefined;
    throw error;
  });
  return apiPromise;
}

const VIDEO_ERRORS = {
  2: 'YouTube rejected this video ID because it is invalid.',
  5: 'YouTube could not play this content in its HTML5 player.',
  100: 'This video was not found; it may have been removed or made private.',
  101: 'The video owner has disabled playback in embedded players.',
  150: 'The video owner has disabled playback in embedded players (error 150, equivalent to 101).',
  153: 'YouTube did not receive an HTTP Referer header or equivalent player client identification.',
};

function collectPlayerDiagnostics({ player, host, videoId, errorCode }) {
  let frame = null;
  try { frame = player.getIframe?.() ?? host.querySelector?.('iframe'); } catch { /* Player may already be torn down. */ }
  let width = 0;
  let height = 0;
  try {
    const bounds = frame?.getBoundingClientRect?.();
    width = Math.round(bounds?.width ?? 0);
    height = Math.round(bounds?.height ?? 0);
  } catch { /* Report zero dimensions when the frame is not measurable. */ }
  let reportedVideoId = videoId;
  try { reportedVideoId = player.getVideoData?.()?.video_id || reportedVideoId; } catch { /* Keep the requested ID. */ }
  return {
    errorCode,
    videoId: reportedVideoId || 'unknown',
    origin: globalThis.location?.origin ?? 'unavailable',
    playerWidthCssPx: width,
    playerHeightCssPx: height,
  };
}

/** Create one iframe player bound to the LCD host; track and screen changes reuse it. */
export async function createYouTubePlayer({
  host,
  onState = () => {},
  onError = () => {},
  onTime = () => {},
  apiLoader = loadYouTubeIframeApi,
} = {}) {
  const api = await apiLoader();
  if (!host) throw new Error('A YouTube player host is required.');
  const target = host.ownerDocument.createElement('div');
  target.id = `spod-youtube-player-${++playerSequence}`;
  host.replaceChildren(target);

  let player;
  let destroyed = false;
  let ready = false;
  let pendingVideoId = null;
  let pendingMutedAutoplay = false;
  let pendingVolume = 75;
  let activeVideoId = null;
  let timeTimer = null;
  const playerStates = api.PlayerState ?? {};

  const readTime = () => {
    if (!ready || destroyed) return;
    try {
      onTime({
        currentTime: Number(player.getCurrentTime?.()) || 0,
        duration: Number(player.getDuration?.()) || 0,
      });
    } catch { /* The iframe may be unloading while the route is leaving. */ }
  };

  const setPolling = (playing) => {
    if (timeTimer) clearInterval(timeTimer);
    timeTimer = playing ? setInterval(readTime, 400) : null;
    if (!playing) readTime();
  };

  player = new api.Player(target, {
    width: '100%',
    height: '100%',
    playerVars: {
      autoplay: 1,
      controls: 1,
      disablekb: 0,
      fs: 1,
      playsinline: 1,
      rel: 0,
      origin: globalThis.location?.origin,
    },
    events: {
      onReady(event) {
        ready = true;
        const iframe = event.target.getIframe?.();
        if (iframe) {
          // The fullscreen control is only exposed when the iframe explicitly
          // grants fullscreen capability. Set both the legacy boolean attribute
          // and the Permissions Policy feature for stricter mobile browsers.
          iframe.allowFullscreen = true;
          iframe.setAttribute('allowfullscreen', '');
          iframe.setAttribute('webkitallowfullscreen', '');
          iframe.setAttribute('mozallowfullscreen', '');
          const allowedFeatures = new Set((iframe.getAttribute('allow') ?? '').split(';').map((feature) => feature.trim()).filter(Boolean));
          allowedFeatures.add('autoplay');
          allowedFeatures.add('fullscreen');
          allowedFeatures.add('picture-in-picture');
          iframe.setAttribute('allow', [...allowedFeatures].join('; '));
        }
        try { event.target.setVolume?.(pendingVolume); } catch { /* Keep default volume if unavailable. */ }
        onState('ready');
        if (pendingVideoId) {
          const videoId = pendingVideoId;
          const mutedAutoplay = pendingMutedAutoplay;
          pendingVideoId = null;
          pendingMutedAutoplay = false;
          if (mutedAutoplay) player.mute();
          player.loadVideoById(videoId);
        }
      },
      onAutoplayBlocked() { onState('autoplay-blocked'); },
      onStateChange(event) {
        const state = event.data;
        if (state === playerStates.PLAYING || state === 1) {
          setPolling(true);
          onState('playing');
        } else if (state === playerStates.PAUSED || state === 2) {
          setPolling(false);
          onState('paused');
        } else if (state === playerStates.BUFFERING || state === 3) {
          onState('buffering');
        } else if (state === playerStates.ENDED || state === 0) {
          setPolling(false);
          onState('ended');
        } else if (state === playerStates.CUED || state === 5) {
          onState('cued');
        }
      },
      onError(event) {
        setPolling(false);
        const diagnostics = collectPlayerDiagnostics({ player, host, videoId: activeVideoId, errorCode: event.data });
        onError({ code: event.data, message: VIDEO_ERRORS[event.data] ?? `YouTube could not play this video (error ${event.data}).`, diagnostics });
      },
    },
  });

  return {
    load(videoId, { mutedAutoplay = false } = {}) {
      if (destroyed) return;
      activeVideoId = videoId;
      if (ready) {
        if (mutedAutoplay) player.mute();
        player.loadVideoById(videoId);
      } else {
        pendingVideoId = videoId;
        pendingMutedAutoplay = mutedAutoplay;
      }
    },
    play() { if (ready && !destroyed) player.playVideo(); },
    unMute() { if (ready && !destroyed) player.unMute(); },
    pause() { if (ready && !destroyed) player.pauseVideo(); },
    stop() { if (ready && !destroyed) player.stopVideo(); },
    seek(seconds) { if (ready && !destroyed) player.seekTo(Math.max(0, seconds), true); },
    setVolume(value) {
      pendingVolume = Math.max(0, Math.min(100, Number(value) || 0));
      if (ready && !destroyed) player.setVolume(pendingVolume);
    },
    getVolume() {
      try { return ready && !destroyed ? player.getVolume() : 75; } catch { return 75; }
    },
    destroy() {
      destroyed = true;
      if (timeTimer) clearInterval(timeTimer);
      player.destroy();
      host.replaceChildren();
    },
  };
}
