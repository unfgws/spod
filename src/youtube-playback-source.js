const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

function recordAt(source, id) {
  return source?.tracks?.[id] ?? null;
}

function validVideoId(value) {
  return typeof value === 'string' && VIDEO_ID_PATTERN.test(value) ? value : null;
}

function resolvedSource({ catalogueTrackId, videoId, videoUrl, lastfmUrl, source, uncertainty = null, selectionMethod = null, candidateTitle = null, candidateChannel = null, durationSeconds = null }) {
  return {
    catalogueTrackId,
    videoId,
    videoUrl: typeof videoUrl === 'string' && videoUrl ? videoUrl : `https://www.youtube.com/watch?v=${videoId}`,
    lastfmUrl: typeof lastfmUrl === 'string' && lastfmUrl ? lastfmUrl : null,
    source,
    uncertainty,
    selectionMethod,
    candidateTitle,
    candidateChannel,
    durationSeconds,
  };
}

/** Resolve one catalogue track without inferring a candidate from its score or order. */
export function resolvePlaybackSource(catalogueTrackId, {
  youtubeLinks,
  candidateData,
  verificationOverlay,
} = {}) {
  if (typeof catalogueTrackId !== 'string' || !catalogueTrackId) return null;

  const mapping = recordAt(youtubeLinks, catalogueTrackId);
  const candidateSet = recordAt(candidateData, catalogueTrackId);
  const selection = verificationOverlay?.selections?.[catalogueTrackId]
    ?? verificationOverlay?.verifiedSelections?.[catalogueTrackId];

  if (mapping?.status === 'matched') {
    const videoId = validVideoId(mapping.youtube?.youtubeId);
    if (videoId) {
      return resolvedSource({
        catalogueTrackId,
        videoId,
        videoUrl: mapping.youtube?.url,
        lastfmUrl: mapping.lastfmMatch?.url ?? candidateSet?.lastfmTrackUrl,
        source: 'lastfm-mapping',
      });
    }
  }

  const verified = selection?.verified === true;
  const provisional = selection?.status === 'provisional' && selection.userAuthorized === true;
  if ((verified || provisional) && candidateSet?.status === 'uncertain') {
    const videoId = validVideoId(selection.videoId);
    const selectedCandidate = candidateSet.candidates?.find((candidate) => candidate.videoId === videoId);
    if (videoId && selectedCandidate) {
      return resolvedSource({
        catalogueTrackId,
        videoId,
        videoUrl: selectedCandidate.videoUrl,
        lastfmUrl: candidateSet.lastfmTrackUrl,
        source: verified ? 'verified-selection' : 'provisional-first-candidate',
        uncertainty: provisional ? 'uncertain' : null,
        selectionMethod: provisional ? selection.selectionMethod : 'verified-selection',
        candidateTitle: selectedCandidate.title,
        candidateChannel: selectedCandidate.channel,
        durationSeconds: selectedCandidate.durationSeconds,
      });
    }
  }

  if (candidateSet?.status === 'auto_accepted') {
    const videoId = validVideoId(candidateSet.acceptedCandidate?.videoId);
    if (videoId) {
      return resolvedSource({
        catalogueTrackId,
        videoId,
        videoUrl: candidateSet.acceptedCandidate?.videoUrl,
        lastfmUrl: candidateSet.lastfmTrackUrl,
        source: 'auto-accepted-candidate',
      });
    }
  }

  return null;
}

/** Build a catalogue-ID keyed lookup for the playback layer. */
export function buildPlaybackSourceMap({ catalogue, youtubeLinks, candidateData, verificationOverlay } = {}) {
  const sources = {};
  for (const track of catalogue?.tracks ?? []) {
    const source = resolvePlaybackSource(track.id, { youtubeLinks, candidateData, verificationOverlay });
    if (source) sources[track.id] = source;
  }
  return sources;
}
