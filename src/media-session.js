/** Connect sPod playback to browser/OS media controls when Media Session is available. */
export function connectIpodMediaSession({
  navigatorObject = globalThis.navigator,
  MediaMetadataConstructor = globalThis.MediaMetadata,
  onPlay = () => {},
  onPause = () => {},
  onStop = () => {},
  onPrevious = () => {},
  onNext = () => {},
  onSeek = () => {},
  onSeekBy = () => {},
} = {}) {
  const session = navigatorObject?.mediaSession;
  if (!session || typeof session.setActionHandler !== 'function') return null;

  const actions = {
    play: onPlay,
    pause: onPause,
    stop: onStop,
    previoustrack: onPrevious,
    nexttrack: onNext,
    seekto: ({ seekTime }) => { if (Number.isFinite(seekTime)) onSeek(seekTime); },
    seekbackward: ({ seekOffset = 10 } = {}) => onSeekBy(-Math.max(0, Number(seekOffset) || 10)),
    seekforward: ({ seekOffset = 10 } = {}) => onSeekBy(Math.max(0, Number(seekOffset) || 10)),
  };
  const registered = [];
  for (const [action, handler] of Object.entries(actions)) {
    try {
      session.setActionHandler(action, handler);
      registered.push(action);
    } catch { /* Browsers can reject action types they do not support. */ }
  }

  return {
    setMetadata({ title, artist, album, artwork = [] } = {}) {
      if (typeof MediaMetadataConstructor !== 'function') return;
      const textMetadata = {
        title: title || 'sPod',
        artist: artist || '',
        album: album || '',
      };
      try {
        session.metadata = new MediaMetadataConstructor({ ...textMetadata, artwork });
      } catch {
        try { session.metadata = new MediaMetadataConstructor(textMetadata); } catch { /* Media metadata is an optional enhancement. */ }
      }
    },
    setPlaybackState(state) {
      if (!['none', 'paused', 'playing'].includes(state)) return;
      try { session.playbackState = state; } catch { /* Ignore unsupported session updates. */ }
    },
    setPosition({ duration, position, playbackRate = 1 } = {}) {
      if (typeof session.setPositionState !== 'function') return;
      if (!Number.isFinite(duration) || duration <= 0) {
        try { session.setPositionState({}); } catch { /* Position state is optional. */ }
        return;
      }
      const safePosition = Math.min(duration, Math.max(0, Number(position) || 0));
      try { session.setPositionState({ duration, position: safePosition, playbackRate }); } catch { /* Ignore invalid platform position updates. */ }
    },
    clear() {
      for (const action of registered) {
        try { session.setActionHandler(action, null); } catch { /* Teardown should remain best-effort. */ }
      }
      try { session.metadata = null; } catch { /* Ignore unsupported metadata clearing. */ }
      try { session.playbackState = 'none'; } catch { /* Ignore unsupported state clearing. */ }
      try { session.setPositionState?.({}); } catch { /* Ignore unsupported position clearing. */ }
    },
  };
}
