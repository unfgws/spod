import { currentIpodFrame } from './ipod-state.js';
import { renderSpodDoc } from './docs.js';

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function youtubeWatchUrl(videoId) {
  return /^[\w-]{11}$/.test(String(videoId ?? ''))
    ? `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
    : '';
}

export function getPlaybackAvailability({ source, playerStatus = 'idle', diagnostics = null, error = '' } = {}) {
  if (!source?.videoId) return { label: 'Unavailable', message: 'No YouTube video is mapped for this track.', openUrl: '' };
  const code = Number(diagnostics?.errorCode);
  if (playerStatus === 'error' && (code === 101 || code === 150)) {
    return {
      label: 'This YouTube video isn’t playable in the web embed.',
      message: 'This YouTube video isn’t playable in the web embed.',
      openUrl: youtubeWatchUrl(source.videoId),
    };
  }
  if (playerStatus === 'error' && code === 100) {
    return { label: 'Video unavailable', message: 'YouTube could not find this video; it may have been removed or made private.', openUrl: '' };
  }
  if (playerStatus === 'error' && code === 2) {
    return { label: 'Invalid video ID', message: 'YouTube rejected the mapped video ID.', openUrl: '' };
  }
  if (playerStatus === 'error' && code === 5) {
    return { label: 'Playback failed', message: 'YouTube could not play this content in its HTML5 player.', openUrl: '' };
  }
  if (playerStatus === 'error' && code === 153) {
    return { label: 'Player identity error', message: 'YouTube did not receive an HTTP Referer header or equivalent player client identification.', openUrl: '' };
  }
  if (playerStatus === 'error') {
    return { label: 'Playback error', message: error || 'YouTube could not play this video.', openUrl: '' };
  }
  const labels = {
    playing: 'Playing', paused: 'Paused', buffering: 'Buffering', loading: 'Loading video',
    ended: 'Track ended', cued: 'Video ready', ready: 'Ready to play', idle: 'Ready to play',
  };
  return { label: labels[playerStatus] ?? 'Ready to play', message: 'YouTube video mapped.', openUrl: '' };
}

export function renderIpodScreen(state, screenElement, {
  presentation = 'navigation',
  source = null,
  playerStatus = 'idle',
  currentTime = 0,
  duration = 0,
  volume = 75,
  error = '',
  diagnostics = null,
  screenOverride = null,
  appearance = 'light',
  mutedAutoplay = false,
} = {}) {
  const frame = currentIpodFrame(state);
  const screen = screenOverride ?? frame.screen;
  const title = screenElement.querySelector('[data-screen-title]');
  const list = screenElement.querySelector('[data-screen-list]');
  const detail = screenElement.querySelector('[data-screen-detail]');
  const selectedAnnouncement = screenElement.querySelector('[data-screen-announcement]');
  const playbackView = screenElement.querySelector('[data-playback-view]');
  const nowPlayingView = screenElement.querySelector('[data-now-playing-view]');
  const lastfmLink = screenElement.querySelector('[data-lastfm-link]');
  const hasDetail = screen.isDetail === true || typeof screen.detail === 'string';
  const isTrack = screen.detailKind === 'track';
  const showPlayback = presentation === 'youtube' && isTrack;
  const showDetails = presentation !== 'youtube' && hasDetail;
  const availability = getPlaybackAvailability({ source, playerStatus, diagnostics, error });
  const videoCropToggle = screenElement.querySelector('[data-video-crop]');

  title.textContent = screen.title;
  list.replaceChildren();
  detail.hidden = !showDetails;
  detail.dataset.kind = screen.detailKind ?? '';
  if (screen.detailKind !== 'doc') delete detail.dataset.docFile;
  if (screen.detailKind === 'doc') {
    renderSpodDoc(detail, screen.docFile);
  } else if (screen.detailKind === 'notice' && screen.detailTitle) {
    const noticeTitle = document.createElement('strong');
    noticeTitle.className = 'ipod-screen__notice-title';
    noticeTitle.textContent = screen.detailTitle;
    const noticeCopy = document.createElement('span');
    noticeCopy.className = 'ipod-screen__notice-copy';
    const paragraphs = String(screen.detail ?? '').split(/\n\s*\n/).filter((paragraph) => paragraph.length > 0);
    noticeCopy.replaceChildren(...paragraphs.map((paragraph) => {
      const paragraphElement = document.createElement('span');
      paragraphElement.className = 'ipod-screen__notice-paragraph';
      paragraphElement.dataset.noticeParagraph = '';
      paragraphElement.textContent = paragraph;
      return paragraphElement;
    }));
    detail.replaceChildren(noticeTitle, noticeCopy);
  } else {
    detail.textContent = screen.detail ?? '';
  }
  list.hidden = hasDetail;
  if (playbackView) playbackView.hidden = !showPlayback;
  if (videoCropToggle) videoCropToggle.hidden = !showPlayback || !source?.videoId || playerStatus === 'error';
  if (nowPlayingView) nowPlayingView.hidden = !showDetails || !isTrack;
  if (lastfmLink) {
    lastfmLink.hidden = !showDetails || !isTrack || !source?.lastfmUrl;
    if (source?.lastfmUrl) lastfmLink.href = source.lastfmUrl;
  }
  const openYoutube = screenElement.querySelector('[data-open-youtube]');
  const videoErrorLink = screenElement.querySelector('[data-video-error-link]');
  for (const link of [openYoutube, videoErrorLink]) {
    if (!link) continue;
    link.hidden = !availability.openUrl;
    if (availability.openUrl) link.href = availability.openUrl;
  }
  if (showDetails && isTrack) {
    const sourceBadge = screenElement.querySelector('[data-now-playing-source]');
    const state = screenElement.querySelector('[data-now-playing-state]');
    const youtubeAvailability = screenElement.querySelector('[data-youtube-availability]');
    const playAction = screenElement.querySelector('[data-now-playing-play-pause]');
    sourceBadge.textContent = !source ? 'NO VIDEO MAPPED'
      : source.uncertainty ? 'Meh Match'
        : source.source === 'auto-accepted-candidate' ? 'AUTO ACCEPTED' : 'MATCHED SOURCE';
    sourceBadge.dataset.uncertain = String(Boolean(source?.uncertainty));
    state.textContent = playerStatus === 'playing' ? 'Playing'
      : playerStatus === 'paused' ? 'Paused'
        : playerStatus === 'buffering' ? 'Buffering…'
          : playerStatus === 'loading' ? 'Loading…'
            : playerStatus === 'ended' ? 'Ended'
              : playerStatus === 'error' ? 'Playback error' : 'Ready';
    youtubeAvailability.textContent = `YouTube: ${availability.label}`;
    playAction.disabled = !source || [101, 150, 100, 2, 5].includes(Number(diagnostics?.errorCode));
    playAction.textContent = mutedAutoplay ? '♫ Sound' : playerStatus === 'playing' || playerStatus === 'buffering' ? 'Ⅱ Pause' : '▶ Play';
    playAction.setAttribute('aria-label', mutedAutoplay ? 'Turn sound on' : playerStatus === 'playing' ? 'Pause playback' : 'Play playback');
  }

  if (showPlayback) {
    const badge = screenElement.querySelector('[data-source-badge]');
    const status = screenElement.querySelector('[data-playback-status]');
    const track = screenElement.querySelector('[data-playback-track]');
    const elapsed = screenElement.querySelector('[data-elapsed]');
    const remaining = screenElement.querySelector('[data-remaining]');
    const seek = screenElement.querySelector('[data-seek]');
    const playPause = screenElement.querySelector('[data-play-pause]');
    const volumeControl = screenElement.querySelector('[data-volume]');
    const errorElement = screenElement.querySelector('[data-player-error]');
    const diagnosticsElement = screenElement.querySelector('[data-player-diagnostics]');
    const diagnosticsSummary = screenElement.querySelector('[data-diagnostics-summary]');
    const diagnosticsBody = screenElement.querySelector('[data-diagnostics-body]');
    badge.textContent = !source ? 'UNAVAILABLE'
      : source?.uncertainty
      ? 'Meh Match'
      : source?.source === 'auto-accepted-candidate' ? 'AUTO ACCEPTED' : 'MATCHED';
    badge.dataset.uncertain = String(Boolean(source?.uncertainty));
    track.textContent = `${screen.title}${source?.candidateTitle ? ` · ${source.candidateTitle}` : ''}`;
    status.textContent = playerStatus === 'playing' ? 'Playing'
      : playerStatus === 'paused' ? 'Paused'
        : playerStatus === 'buffering' ? 'Buffering…'
          : playerStatus === 'autoplay-blocked' ? 'Tap Play to start'
          : playerStatus === 'loading' ? 'Loading video…'
            : playerStatus === 'ended' ? 'Track ended'
              : playerStatus === 'unavailable' ? 'Video unavailable'
                : playerStatus === 'error' ? 'Playback error' : 'Ready';
    elapsed.textContent = formatTime(currentTime);
    remaining.textContent = `−${formatTime(Math.max(0, duration - currentTime))}`;
    seek.max = String(duration || 0);
    seek.value = String(Math.min(currentTime, duration || 0));
    seek.disabled = !duration;
    playPause.textContent = mutedAutoplay ? '♫' : playerStatus === 'playing' || playerStatus === 'buffering' ? 'Ⅱ' : '▶';
    playPause.setAttribute('aria-label', mutedAutoplay ? 'Turn sound on' : playerStatus === 'playing' ? 'Pause' : 'Play');
    volumeControl.value = String(volume);
    const message = playerStatus === 'error' || !source ? availability.message : '';
    errorElement.hidden = !message;
    errorElement.textContent = message;
    const videoPlayPause = screenElement.querySelector('[data-play-pause]');
    videoPlayPause.disabled = !source || [101, 150, 100, 2, 5].includes(Number(diagnostics?.errorCode));
    if (diagnosticsElement) {
      diagnosticsElement.hidden = !error || !diagnostics;
      if (diagnostics) {
        const code = diagnostics.errorCode ?? 'unknown';
        diagnosticsSummary.textContent = `YouTube error ${code} · ${diagnostics.videoId ?? 'unknown video'}`;
        diagnosticsBody.textContent = [
          `Raw error code: ${code}`,
          `Video ID: ${diagnostics.videoId ?? 'unknown'}`,
          `Page origin: ${diagnostics.origin ?? 'unavailable'}`,
          `Player dimensions: ${diagnostics.playerWidthCssPx ?? 0} × ${diagnostics.playerHeightCssPx ?? 0} CSS px`,
        ].join('\n');
      }
    }
  }

  if (screen.items?.length) {
    for (const [index, item] of screen.items.entries()) {
      const row = document.createElement('li');
      row.className = 'ipod-screen__row';
      row.dataset.selected = String(index === frame.selectedIndex);
      row.setAttribute('aria-current', index === frame.selectedIndex ? 'true' : 'false');

      const label = document.createElement('span');
      label.textContent = item.action === 'set-appearance'
        ? `${appearance === item.appearance ? '✓ ' : ''}${item.label}`
        : item.label;
      row.append(label);
      if (item.screen || typeof item.detail === 'string') {
        const arrow = document.createElement('span');
        arrow.className = 'ipod-screen__arrow';
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '›';
        row.append(arrow);
      }
      list.append(row);
    }

    const selectedRow = list.children[frame.selectedIndex];
    if (selectedRow) {
      if (selectedRow.offsetTop < list.scrollTop) list.scrollTop = selectedRow.offsetTop;
      else if (selectedRow.offsetTop + selectedRow.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = selectedRow.offsetTop + selectedRow.offsetHeight - list.clientHeight;
      }
    }
    selectedAnnouncement.textContent = `${screen.title}, ${screen.items[frame.selectedIndex]?.label ?? ''}, ${frame.selectedIndex + 1} of ${screen.items.length}`;
  } else {
    selectedAnnouncement.textContent = screen.isDetail && screen.detail
      ? `${screen.title}. ${screen.detail}`
      : screen.title;
  }
}
