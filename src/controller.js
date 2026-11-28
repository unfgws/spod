import { backIpod, canStepIpodDetail, createIpodState, currentIpodFrame, enterIpodSelection, moveIpodSelection, stepIpodDetail } from './ipod-state.js?v=docs-1';
import { renderIpodScreen } from './screen.js?v=docs-1';
import { createYouTubePlayer } from './youtube-player.js';
import { connectIpodMediaSession } from './media-session.js';
import { consumeAngularMovement, getAngularDelta } from './wheel-geometry.js';
import { emitIpodHaptic } from './haptics.js';

const angleAt = (event, element) => {
  const bounds = element.getBoundingClientRect();
  return Math.atan2(event.clientY - (bounds.top + bounds.height / 2), event.clientX - (bounds.left + bounds.width / 2)) * 180 / Math.PI;
};

export function mountIpod(root = document.querySelector('[data-ipod]'), { onLoadLibrary } = {}) {
  if (!root || root.dataset.mounted === 'true') return;
  const menuData = root.querySelector('[data-ipod-menu-data]')?.textContent;
  if (!menuData) return;
  let menu;
  let playbackSources = {};
  try {
    const parsed = JSON.parse(menuData);
    menu = parsed.menu ?? parsed;
    playbackSources = parsed.playbackSources ?? {};
  } catch {
    return;
  }
  root.dataset.mounted = 'true';

  const wheel = root.querySelector('[data-ipod-wheel]');
  const screen = root.querySelector('[data-ipod-screen]');
  const menuButton = root.querySelector('[data-ipod-menu]');
  const selectButton = root.querySelector('[data-ipod-select]');
  const previousButton = root.querySelector('[data-ipod-previous]');
  const nextButton = root.querySelector('[data-ipod-next]');
  const playbackHost = root.querySelector('[data-player-host]');
  const showVideoButton = root.querySelector('[data-show-video]');
  const showNowPlayingButton = root.querySelector('[data-show-now-playing]');
  const playPauseButton = root.querySelector('[data-play-pause]');
  const nowPlayingPlayPauseButton = root.querySelector('[data-now-playing-play-pause]');
  const seekControl = root.querySelector('[data-seek]');
  const volumeControl = root.querySelector('[data-volume]');
  const videoCropToggle = root.querySelector('[data-video-crop]');
  const videoFrame = root.querySelector('.ipod-playback__video-frame');
  const dragThreshold = 26;
  const startWithDefaultTrack = true;
  const appearanceStorageKey = 'spod-appearance';
  const defaultTrackId = 'track-e67a1a4e41b6f2fec9e3';
  const findTrackPath = (screen, catalogueTrackId, path = []) => {
    for (let index = 0; index < (screen.items?.length ?? 0); index += 1) {
      const item = screen.items[index];
      const nextPath = [...path, index];
      if (item.catalogueTrackId === catalogueTrackId) return nextPath;
      if (item.screen) {
        const nestedPath = findTrackPath(item.screen, catalogueTrackId, nextPath);
        if (nestedPath) return nestedPath;
      }
    }
    return null;
  };
  const stateForTrack = (rootMenu, catalogueTrackId) => {
    const path = findTrackPath(rootMenu, catalogueTrackId);
    if (!path) return null;
    let nextState = createIpodState(rootMenu);
    for (const selectedIndex of path) {
      const frame = currentIpodFrame(nextState);
      nextState = { stack: [...nextState.stack.slice(0, -1), { ...frame, selectedIndex }] };
      nextState = enterIpodSelection(nextState);
    }
    return nextState;
  };
  const findScreenPath = (screen, screenId, path = []) => {
    if (screen.id === screenId) return path;
    for (let index = 0; index < (screen.items?.length ?? 0); index += 1) {
      const item = screen.items[index];
      if (!item.screen) continue;
      const nestedPath = findScreenPath(item.screen, screenId, [...path, index]);
      if (nestedPath) return nestedPath;
    }
    return null;
  };
  const stateForScreen = (rootMenu, screenId) => {
    const path = findScreenPath(rootMenu, screenId);
    if (!path) return null;
    let nextState = createIpodState(rootMenu);
    for (const selectedIndex of path) {
      const frame = currentIpodFrame(nextState);
      nextState = { stack: [...nextState.stack.slice(0, -1), { ...frame, selectedIndex }] };
      nextState = enterIpodSelection(nextState);
    }
    return nextState;
  };
  let state = createIpodState(menu);
  if (startWithDefaultTrack) {
    state = stateForTrack(menu, defaultTrackId) ?? state;
  }
  let appearance = 'pink';
  try {
    const storage = root.ownerDocument.defaultView?.localStorage;
    const savedAppearance = storage?.getItem(appearanceStorageKey)
      ?? storage?.getItem('spod-appearance-misfit')
      ?? storage?.getItem('spod-appearance');
    if (savedAppearance === 'dark' || savedAppearance === 'light' || savedAppearance === 'pink') appearance = savedAppearance;
  } catch { /* Storage can be unavailable in private or embedded contexts. */ }
  const applyAppearance = () => {
    root.dataset.appearance = appearance;
    root.ownerDocument.body.dataset.spodAppearance = appearance;
    const wordmark = root.ownerDocument.querySelector('.wordmark');
    const wordmarkColor = appearance === 'pink' ? '#f5dce6' : '#ededed';
    if (wordmark) {
      wordmark.style.color = wordmarkColor;
      const punctuation = wordmark.querySelector('span');
      if (punctuation) punctuation.style.color = appearance === 'pink' ? '#d77ca2' : wordmarkColor;
    }
    const themeColor = root.ownerDocument.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = appearance === 'pink' ? '#f5dce6' : appearance === 'dark' ? '#08090c' : appearance === 'light' ? '#050505' : '#f7f7f5';
  };
  applyAppearance();
  let previousAngle = null;
  let accumulatedAngle = 0;
  let activeNoticeParagraph = -1;
  let activePointer = null;
  let presentation = startWithDefaultTrack && currentIpodFrame(state).screen.detailKind === 'track' ? 'youtube' : 'navigation';
  let activeTrackId = null;
  let activeSource = null;
  let playerAdapter = null;
  let playerPromise = null;
  let playerStatus = 'idle';
  let mutedAutoplay = false;
  let requestInitialAutoplay = startWithDefaultTrack && currentIpodFrame(state).screen.detailKind === 'track';
  let currentTime = 0;
  let duration = 0;
  let volume = 75;
  let playerError = '';
  let playerDiagnostics = null;
  let mediaSessionBridge = null;
  let destroyed = false;
  let activeTrackScreen = null;
  let completedDetailOverride = null;

  const syncMediaMetadata = () => {
    if (!activeTrackScreen) return;
    const readMetadataField = (field) => activeTrackScreen.detail?.match(new RegExp(`^${field}:\\s*(.*)$`, 'm'))?.[1]?.trim() ?? '';
    const trackNumber = readMetadataField('Track');
    const title = trackNumber && activeTrackScreen.title.startsWith(`${trackNumber} · `)
      ? activeTrackScreen.title.slice(`${trackNumber} · `.length)
      : activeTrackScreen.title;
    mediaSessionBridge?.setMetadata({
      title,
      artist: readMetadataField('Artist') || readMetadataField('Album artist'),
      album: readMetadataField('Album'),
      artwork: activeSource?.videoId ? [{
        src: `https://i.ytimg.com/vi/${activeSource.videoId}/hqdefault.jpg`,
        sizes: '480x360',
        type: 'image/jpeg',
      }] : [],
    });
  };

  const announceAudioState = () => {
    root.ownerDocument.defaultView?.dispatchEvent(new CustomEvent('spod-audio-state', {
      detail: { muted: mutedAutoplay || volume === 0 },
    }));
  };

  const ensurePlayer = () => {
    if (playerAdapter) return Promise.resolve(playerAdapter);
    if (playerPromise) return playerPromise;
    if (!playbackHost) return Promise.reject(new Error('Player host is missing.'));
    playerPromise = createYouTubePlayer({
      host: playbackHost,
      onState: (nextStatus) => {
        if (destroyed) return;
        playerStatus = nextStatus;
        if (nextStatus === 'ended') {
          playerStatus = 'ended';
          presentation = 'now-playing';
          const currentScreen = currentIpodFrame(state).screen;
          if (!currentScreen.isDetail || currentScreen.catalogueTrackId !== activeTrackId) completedDetailOverride = activeTrackScreen;
        }
        if (nextStatus === 'playing' || nextStatus === 'paused' || nextStatus === 'ended' || nextStatus === 'cued') playerError = '';
        if (nextStatus === 'playing') syncMediaMetadata();
        mediaSessionBridge?.setPlaybackState(nextStatus === 'playing' || nextStatus === 'buffering' ? 'playing' : 'paused');
        render();
      },
      onError: ({ message, diagnostics }) => {
        if (destroyed) return;
        playerStatus = 'error';
        playerError = message;
        playerDiagnostics = diagnostics ?? null;
        mediaSessionBridge?.setPlaybackState('paused');
        render();
      },
      onTime: (time) => {
        if (destroyed) return;
        currentTime = time.currentTime;
        duration = time.duration;
        mediaSessionBridge?.setPosition({ duration, position: currentTime });
        render();
      },
    }).then((adapter) => {
      if (destroyed) {
        adapter.destroy();
        return null;
      }
      playerAdapter = adapter;
      adapter.setVolume(volume);
      if (activeSource?.videoId) {
        const startMuted = requestInitialAutoplay;
        requestInitialAutoplay = false;
        mutedAutoplay = startMuted;
        announceAudioState();
        adapter.load(activeSource.videoId, { mutedAutoplay: startMuted });
      }
      return adapter;
    }).catch((error) => {
      if (destroyed) return null;
      playerStatus = 'error';
      playerError = error?.message || 'Could not start the YouTube player.';
      playerPromise = null;
      render();
      return null;
    });
    return playerPromise;
  };

  const syncTrack = () => {
    const currentScreen = currentIpodFrame(state).screen;
    if (!currentScreen.isDetail || currentScreen.detailKind !== 'track' || !currentScreen.catalogueTrackId) return;
    const catalogueTrackId = currentScreen.catalogueTrackId;
    if (catalogueTrackId === activeTrackId) return;
    activeTrackId = catalogueTrackId;
    activeTrackScreen = currentScreen;
    completedDetailOverride = null;
    activeSource = playbackSources[catalogueTrackId] ?? null;
    currentTime = 0;
    duration = 0;
    playerError = '';
    playerDiagnostics = null;
    syncMediaMetadata();
    mediaSessionBridge?.setPosition({ duration: 0, position: 0 });
    if (!activeSource) {
      playerStatus = 'unavailable';
      playerAdapter?.stop();
      return;
    }
    playerStatus = 'loading';
    if (playerAdapter) {
      const startMuted = requestInitialAutoplay;
      requestInitialAutoplay = false;
      mutedAutoplay = startMuted;
      announceAudioState();
      playerAdapter.load(activeSource.videoId, { mutedAutoplay: startMuted });
    }
    else void ensurePlayer();
  };

  const render = () => {
    syncTrack();
    renderIpodScreen(state, screen, {
      presentation,
      source: activeSource,
      playerStatus,
      currentTime,
      duration,
      volume,
      error: playerError,
      diagnostics: playerDiagnostics,
      screenOverride: completedDetailOverride,
      appearance,
      mutedAutoplay,
    });
    const currentScreen = currentIpodFrame(state).screen;
    const isTrackScreen = currentScreen.detailKind === 'track';
    const canMoveMenu = (currentScreen.items?.length ?? 0) > 1;
    if (previousButton) {
      previousButton.disabled = isTrackScreen ? !canStepIpodDetail(state, -1) : !canMoveMenu;
      previousButton.setAttribute('aria-label', isTrackScreen ? 'Previous track' : 'Previous item');
    }
    if (nextButton) {
      nextButton.disabled = isTrackScreen ? !canStepIpodDetail(state, 1) : !canMoveMenu;
      nextButton.setAttribute('aria-label', isTrackScreen ? 'Next track' : 'Next item');
    }
    const isTrackDetail = currentIpodFrame(state).screen.detailKind === 'track' || Boolean(completedDetailOverride);
    selectButton.setAttribute('aria-label', isTrackDetail
      ? (playerStatus === 'playing' ? 'Pause playback' : 'Play playback')
      : 'Select highlighted menu item');
  };
  const move = (steps) => {
    const nextState = moveIpodSelection(state, steps);
    if (nextState === state) return;
    state = nextState;
    presentation = currentIpodFrame(state).screen.isDetail ? 'now-playing' : 'navigation';
    emitIpodHaptic(7);
    render();
  };
  const select = () => {
    const frame = currentIpodFrame(state);
    const selectedItem = frame.screen.items?.[frame.selectedIndex];
    if (selectedItem?.action === 'load-library') {
      onLoadLibrary?.();
      return;
    }
    if (selectedItem?.action === 'set-appearance' && ['dark', 'light', 'pink'].includes(selectedItem.appearance)) {
      appearance = selectedItem.appearance;
      applyAppearance();
      try { root.ownerDocument.defaultView?.localStorage.setItem(appearanceStorageKey, appearance); } catch { /* Keep the selection active for this visit. */ }
      emitIpodHaptic(12);
      render();
      return;
    }
    const nextState = enterIpodSelection(state);
    if (nextState === state) return;
    state = nextState;
    presentation = currentIpodFrame(state).screen.isDetail ? 'now-playing' : 'navigation';
    emitIpodHaptic(12);
    render();
  };
  const back = () => {
    if (completedDetailOverride) {
      completedDetailOverride = null;
      presentation = 'navigation';
      render();
      return;
    }
    const nextState = backIpod(state);
    if (nextState === state) return;
    state = nextState;
    presentation = 'navigation';
    emitIpodHaptic(9);
    render();
  };
  const stepTrack = (direction) => {
    const nextState = stepIpodDetail(state, direction);
    if (nextState === state) return;
    state = nextState;
    presentation = 'now-playing';
    emitIpodHaptic(12);
    render();
  };
  const stepCurrentSelection = (direction) => {
    if (currentIpodFrame(state).screen.detailKind === 'track') stepTrack(direction);
    else move(direction);
  };

  const togglePlayback = () => {
    if (!activeSource || [101, 150, 100, 2, 5].includes(Number(playerDiagnostics?.errorCode))) return;
    if (mutedAutoplay) {
      mutedAutoplay = false;
      announceAudioState();
      playerAdapter?.unMute();
      void ensurePlayer().then((player) => player?.play());
      render();
      return;
    }
    if (playerStatus === 'playing' || playerStatus === 'buffering') playerAdapter?.pause();
    else void ensurePlayer().then((player) => player?.play());
  };

  mediaSessionBridge = connectIpodMediaSession({
    navigatorObject: root.ownerDocument.defaultView?.navigator,
    MediaMetadataConstructor: root.ownerDocument.defaultView?.MediaMetadata,
    onPlay: togglePlayback,
    onPause: () => playerAdapter?.pause(),
    onStop: () => {
      playerAdapter?.stop();
      playerStatus = 'paused';
      mediaSessionBridge?.setPlaybackState('paused');
      render();
    },
    onPrevious: () => stepTrack(-1),
    onNext: () => stepTrack(1),
    onSeek: (time) => {
      currentTime = duration > 0 ? Math.min(duration, Math.max(0, time)) : Math.max(0, time);
      playerAdapter?.seek(currentTime);
      render();
    },
    onSeekBy: (offset) => {
      currentTime = Math.min(duration || Number.MAX_SAFE_INTEGER, Math.max(0, currentTime + offset));
      playerAdapter?.seek(currentTime);
      render();
    },
  });

  menuButton.addEventListener('click', back);
  selectButton.addEventListener('click', () => {
    if (completedDetailOverride || (currentIpodFrame(state).screen.isDetail && currentIpodFrame(state).screen.detailKind === 'track')) {
      togglePlayback();
      return;
    }
    select();
  });
  previousButton?.addEventListener('click', () => stepCurrentSelection(-1));
  nextButton?.addEventListener('click', () => stepCurrentSelection(1));
  showVideoButton?.addEventListener('click', () => { presentation = 'youtube'; render(); });
  showNowPlayingButton?.addEventListener('click', () => { presentation = 'now-playing'; render(); });
  playPauseButton?.addEventListener('click', togglePlayback);
  nowPlayingPlayPauseButton?.addEventListener('click', togglePlayback);
  seekControl?.addEventListener('input', () => {
    const targetTime = Number(seekControl.value);
    if (!Number.isFinite(targetTime)) return;
    currentTime = targetTime;
    playerAdapter?.seek(targetTime);
    render();
  });
  volumeControl?.addEventListener('input', () => {
    volume = Number(volumeControl.value);
    playerAdapter?.setVolume(volume);
    announceAudioState();
    render();
  });
  videoCropToggle?.addEventListener('click', () => {
    const cropped = videoFrame?.dataset.crop !== 'true';
    if (!videoFrame) return;
    videoFrame.dataset.crop = String(cropped);
    videoCropToggle.dataset.cropped = String(cropped);
    videoCropToggle.setAttribute('aria-pressed', String(cropped));
    videoCropToggle.setAttribute('aria-label', cropped ? 'Fit video inside the LCD' : 'Crop video to fill the LCD');
  });

  const noticeParagraphAtScrollTop = (detail) => {
    const paragraphs = [...detail.querySelectorAll('[data-notice-paragraph]')];
    if (!paragraphs.length) return -1;
    const scrollBoundary = detail.getBoundingClientRect().top + 8;
    let currentIndex = 0;
    for (let index = 0; index < paragraphs.length; index += 1) {
      if (paragraphs[index].getBoundingClientRect().top > scrollBoundary) break;
      currentIndex = index;
    }
    return currentIndex;
  };

  // Links between documents open inside the player.
  screen.addEventListener('click', (event) => {
    const docLink = event.target.closest('[data-doc-link]');
    if (!docLink) return;
    event.preventDefault();
    const docs = stateForScreen(menu, 'docs');
    if (!docs) return;
    const frame = currentIpodFrame(docs);
    const selectedIndex = frame.screen.items.findIndex((item) => item.id === docLink.dataset.docLink);
    if (selectedIndex < 0) return;
    state = enterIpodSelection({ stack: [...docs.stack.slice(0, -1), { ...frame, selectedIndex }] });
    presentation = 'now-playing';
    render();
  });

  wheel.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button') || (event.pointerType === 'mouse' && event.button !== 0)) return;
    activePointer = event.pointerId;
    previousAngle = angleAt(event, wheel);
    accumulatedAngle = 0;
    const currentScreen = currentIpodFrame(state).screen;
    const detail = screen.querySelector('[data-screen-detail]');
    activeNoticeParagraph = currentScreen.isDetail && ['notice', 'doc'].includes(currentScreen.detailKind) && detail
      ? noticeParagraphAtScrollTop(detail)
      : -1;
    wheel.setPointerCapture(event.pointerId);
  });

  wheel.addEventListener('pointermove', (event) => {
    if (event.pointerId !== activePointer || previousAngle === null) return;
    const nextAngle = angleAt(event, wheel);
    const delta = getAngularDelta(nextAngle, previousAngle);
    previousAngle = nextAngle;
    const currentScreen = currentIpodFrame(state).screen;
    if (currentScreen.isDetail && ['notice', 'doc'].includes(currentScreen.detailKind)) {
      const detail = screen.querySelector('[data-screen-detail]');
      if (detail && !detail.hidden) {
        detail.scrollTop += delta * 2;
        const paragraphIndex = noticeParagraphAtScrollTop(detail);
        if (paragraphIndex >= 0 && paragraphIndex !== activeNoticeParagraph) {
          activeNoticeParagraph = paragraphIndex;
          emitIpodHaptic(10);
        }
      }
      return;
    }
    const movement = consumeAngularMovement(accumulatedAngle, delta, dragThreshold);
    accumulatedAngle = movement.remainder;
    if (movement.steps) move(movement.steps);
  });

  const endPointer = (event) => {
    if (event.pointerId !== activePointer) return;
    activePointer = null;
    previousAngle = null;
    accumulatedAngle = 0;
    activeNoticeParagraph = -1;
  };
  wheel.addEventListener('pointerup', endPointer);
  wheel.addEventListener('pointercancel', endPointer);
  wheel.addEventListener('lostpointercapture', endPointer);

  root.addEventListener('keydown', (event) => {
    if (event.target !== root) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      if (currentIpodFrame(state).screen.detailKind === 'track') stepTrack(1);
      else move(1);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      if (currentIpodFrame(state).screen.detailKind === 'track') stepTrack(-1);
      else move(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (currentIpodFrame(state).screen.isDetail && currentIpodFrame(state).screen.detailKind === 'track') {
        togglePlayback();
      } else select();
    } else if (event.key === 'Escape' || event.key === 'Backspace') {
      event.preventDefault();
      back();
    }
  });

  render();
  const teardown = () => {
    destroyed = true;
    playerAdapter?.destroy();
    mediaSessionBridge?.clear();
  };
  root.addEventListener('spod:destroy', teardown, { once: true });
  const replaceLibrary = (nextMenu, nextPlaybackSources = {}) => {
    if (!nextMenu) return false;
    const currentScreen = currentIpodFrame(state).screen;
    const currentTrackId = currentScreen.detailKind === 'track' ? currentScreen.catalogueTrackId : null;
    menu = nextMenu;
    playbackSources = nextPlaybackSources;
    if (currentTrackId) {
      const nextState = stateForTrack(menu, currentTrackId);
      if (nextState) {
        state = nextState;
        activeSource = playbackSources[currentTrackId] ?? activeSource;
        activeTrackScreen = currentIpodFrame(state).screen;
      } else {
        state = createIpodState(menu);
        presentation = 'navigation';
      }
    } else {
      state = stateForScreen(menu, currentScreen.id) ?? createIpodState(menu);
      presentation = 'navigation';
    }
    render();
    return true;
  };
  return { getState: () => state, getPlayerStatus: () => playerStatus, replaceLibrary, destroy: teardown };
}
