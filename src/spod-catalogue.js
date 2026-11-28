import { SPOD_DOCS } from './docs.js';

const textKey = (value) => String(value ?? '').trim().normalize('NFKC').toLocaleLowerCase('en');
const cleanText = (value) => typeof value === 'string' && value.trim() ? value.trim() : '';

function countLabel(map, label, sourceOrder) {
  const entry = map.get(label);
  if (entry) entry.count += 1;
  else map.set(label, { count: 1, sourceOrder });
}

function chosenLabel(map, fallback = '') {
  return [...map.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[1].sourceOrder - b[1].sourceOrder)[0]?.[0] ?? fallback;
}

function folderArtistName(track) {
  const parts = String(track.directoryPath ?? '').split('/');
  return parts[0] === 'Artists' ? cleanText(parts[1]) : '';
}

function albumFolderName(track) {
  const parts = String(track.directoryPath ?? '').split('/').filter(Boolean);
  return cleanText(parts.at(-1));
}

export function primarySpodArtist(track) {
  return cleanText(track.metadata?.album_artist)
    || cleanText(track.metadata?.artist)
    || folderArtistName(track);
}

export function trackOrdinal(value) {
  const match = String(value ?? '').match(/^\s*(\d+)/);
  return match ? Number(match[1]) : null;
}

export function formatSpodDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  const wholeSeconds = Math.round(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const remainingSeconds = String(wholeSeconds % 60).padStart(2, '0');
  if (minutes < 60) return `${minutes}:${remainingSeconds}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${remainingSeconds}`;
}

export function formatSpodTrackDetails(track, lyricClassifications = {}) {
  const metadata = track.metadata ?? {};
  const lyricType = track.lyricsPath
    ? lyricClassifications.byLyricsPath?.[track.lyricsPath]
    : '';
  const lyricLabel = lyricType === 'elrc' ? 'ELRC'
    : lyricType === 'lrc' ? 'LRC'
      : lyricType === 'instrumental' ? 'Instrumental' : '';
  const fields = [
    ['Artist', cleanText(metadata.artist)],
    ['Album artist', cleanText(metadata.album_artist)],
    ['Album', cleanText(metadata.album)],
    ['Track', cleanText(metadata.track_number)],
    ['Lyrics', lyricLabel],
    ['Disc', cleanText(metadata.disc_number)],
    ['Duration', formatSpodDuration(track.durationSeconds)],
    ['Format', cleanText(track.format)],
    ['Date', cleanText(metadata.date)],
    ['Genre', cleanText(metadata.genre)],
  ];
  return fields.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`).join('\n');
}

/** Build the small, allowlisted menu tree consumed by the sPod controller. */
export function buildSpodMenu(catalogue, lyricClassifications = {}) {
  const artistGroups = new Map();
  const seenTracks = new Set();
  let sourceOrder = 0;

  for (const track of catalogue?.tracks ?? []) {
    const order = sourceOrder++;
    const uniqueTrackKey = cleanText(track.path) || cleanText(track.id);
    if (uniqueTrackKey && seenTracks.has(uniqueTrackKey)) continue;
    if (uniqueTrackKey) seenTracks.add(uniqueTrackKey);

    const artistLabel = primarySpodArtist(track);
    if (!artistLabel) continue;
    const artistKey = textKey(artistLabel);
    const artist = artistGroups.get(artistKey) ?? {
      key: artistKey,
      labels: new Map(),
      sourceOrder: order,
      albums: new Map(),
    };
    countLabel(artist.labels, artistLabel, order);

    const albumLabel = cleanText(track.metadata?.album) || albumFolderName(track);
    if (!albumLabel) {
      artistGroups.set(artistKey, artist);
      continue;
    }
    const albumKey = textKey(albumLabel);
    const album = artist.albums.get(albumKey) ?? {
      key: albumKey,
      labels: new Map(),
      sourceOrder: order,
      tracks: [],
    };
    countLabel(album.labels, albumLabel, order);
    album.tracks.push({ track, sourceOrder: order });
    artist.albums.set(albumKey, album);
    artistGroups.set(artistKey, artist);
  }

  const artists = [...artistGroups.values()]
    .map((artist) => ({ ...artist, label: chosenLabel(artist.labels) }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base', numeric: true }) || a.key.localeCompare(b.key));

  const artistItems = artists.map((artist, artistIndex) => {
    const albums = [...artist.albums.values()]
      .map((album) => ({ ...album, label: chosenLabel(album.labels) }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base', numeric: true }) || a.key.localeCompare(b.key));

    const albumItems = albums.map((album, albumIndex) => {
      const orderedTracks = [...album.tracks].sort((a, b) => {
        const discA = trackOrdinal(a.track.metadata?.disc_number);
        const discB = trackOrdinal(b.track.metadata?.disc_number);
        const trackA = trackOrdinal(a.track.metadata?.track_number);
        const trackB = trackOrdinal(b.track.metadata?.track_number);
        if (discA !== null || discB !== null) {
          const difference = (discA ?? Number.MAX_SAFE_INTEGER) - (discB ?? Number.MAX_SAFE_INTEGER);
          if (difference) return difference;
        }
        if (trackA !== null || trackB !== null) {
          const difference = (trackA ?? Number.MAX_SAFE_INTEGER) - (trackB ?? Number.MAX_SAFE_INTEGER);
          if (difference) return difference;
        }
        return a.sourceOrder - b.sourceOrder;
      });

      const trackItems = orderedTracks.map(({ track }, trackIndex) => {
        const title = cleanText(track.metadata?.title) || cleanText(track.filename);
        const number = cleanText(track.metadata?.track_number);
        return {
          id: `track-${artistIndex}-${albumIndex}-${trackIndex}`,
          catalogueTrackId: cleanText(track.id),
          label: number ? `${number} · ${title}` : title,
          detailKind: 'track',
          detail: formatSpodTrackDetails(track, lyricClassifications),
        };
      }).filter((item) => item.label);

      return {
        id: `album-${artistIndex}-${albumIndex}`,
        label: album.label,
        screen: { id: `album-screen-${artistIndex}-${albumIndex}`, title: album.label, items: trackItems },
      };
    });

    return {
      id: `artist-${artistIndex}`,
      label: artist.label,
      screen: { id: `artist-screen-${artistIndex}`, title: artist.label, items: albumItems },
    };
  });

  const artistsScreen = { id: 'artists', title: 'Artists', items: artistItems };
  const musicScreen = {
    id: 'music',
    title: 'Music',
    items: [{ id: 'artists', label: 'Artists', screen: artistsScreen }],
  };
  const appearanceScreen = {
    id: 'appearance',
    title: 'Appearance',
    items: [
      { id: 'appearance-light', label: 'Light', action: 'set-appearance', appearance: 'light' },
      { id: 'appearance-pink', label: 'Pink', action: 'set-appearance', appearance: 'pink' },
      { id: 'appearance-dark', label: 'Dark', action: 'set-appearance', appearance: 'dark' },
    ],
  };
  const infoScreen = {
    id: 'info',
    title: 'Info',
    items: [{
      id: 'info-video',
      label: 'Video',
      detailKind: 'notice',
      detailTitle: 'VIDEO NOTICE',
      detail: 'The videos are sourced from YouTube with its standard web API embed; there are known issues with this embed. Some videos might just show a black screen because of the YouTube Player’s strict size/ratio rules. You may want to use a phone or laptop with a standard size ratio, as I have optimised it for these two only, or use the full-screen button in the player (the lower-right button in the YouTube player itself) so it plays properly.\n\nVideo controls are only available in full screen. Note that some videos won’t match the official videos—those are labelled “Meh Match” because the matches were done through a Python script that weighed views, subscribers, etc. too.\n\nYou can comment with the original video link if you find any such; I’ll try to update the links.',
    }, {
      id: 'info-story',
      label: 'Story',
      detailKind: 'notice',
      detailTitle: 'STORY',
      detail: String.raw`Well, let me tell you a story (not oBlock one). The day I finished updating my main website, lyrics files, and music organisation (basically four months’ worth of work; that was the day I completed the lyrics and full-res album art for each song—though polishing is forever an ongoing thing, it was visually and functionally complete).
 I wanted to clean the mess the blog folder (my websites repo)  had made on system as i was done with it & it was well on github.   
    
      I ran : "rm -rf -- /storage/emulated/0/ Projects/blog". Guess what happened (well if you arent familiar, this is wipe command meant to target blog repository except it has gap after 0/ ) Thus it targeted the system.

      
      It didn’t go well; all of my established, organised library was gone within seconds, before I could  comprehend.

Well mobile is my sole device i have and its kinda wirkstation of me ,yeah terminal is cockpit of it. I had 225 of 256 GB of storage filled: about 75 GB of music, 15 GB of photos, 15 GB of videos, 10 GB of photos stuck in a third-party app (a ProCCD mod - Something in it had become corrupted, so I was waiting until next year, when I might get a laptop to extract them using debugging tools; nothing else had worked). I also had about 70 GB of app data (though thats Android’s protected directory so command didnt wipe it), plus my book collection (pdfs of some guide books ,jee book pdfs, and yeah a interesting one - pdf of  collection of alot of textures -which i never found again), digital art archive, and other collected stuff.

Some of the precious things I lost were my lyrics files—mostly ELRCs, about 1,200 of 2,115 songs,  I had manually generated the ELRCs (mostly for hindi tracks around 50 ) with sound data using web tools, one by one. The music collection, artwork, animated art, and lyrics were a huge part of it all. Well, it all vanished.

The leftover from this mess was 1–2 GB of stale files, and they started conflicting with functionality . For reference termux itself crashed at last stage with all sessions marked red, I had to wipe the system. I reset the phone that same day as ofc its needed for my everything.

Now what was it like:

well , minutes after realising what had happened, I panicked. Honestly, I went numb  soon . My first thought was that my  music collection—the one I’d been maintaining for four months—was gone. As usual, I consoled myself with “look forward, regardless.” We can make another library; it’ll just take some more months.

That was around noon. Somehow, I backed up the app data I needed, convinced myself to reset the phone by evening, and did it. For two or three days I felt uneasy, and the whole thing kept haunting me. My positive attitude was there on the surface, but it slowly faded as I  would slowly realise what else had gone with it. It was alot .like some important documents ,My Symfonium app collection, theme- which alone took a lot of time.  And well the photos that were stuck in proccd (yeah they were in protected directory - the irony).And the media that i woukdnt backup to google photos as videos were big - I was basically waiting for next year (idea was to have crappy -low res backups on google (well yeah it uoloaded in express), while having original library  maintained -organised nicely on device & on pc and two nice backups - one in portable sd card other hardisk or so ).

As time passed, I found other things to move on to. That experience will stay in my memory, but the incident itself became a what you call a forever fresh & green moment for me (well that phase of last 5-6months has a heavy influemce on who im so). 

The next day, I had no project to work on and no music library to polish or listen to, so I reshaped my days around being more study focussed, and marked this as an end . Although that didn’t really happen, how do u know? Well otgerwise i wont have been writing this blog in terminal at 1A.M. in morning lol.

However, I decided not to touch or try to build any collections until next year, when I might have a proper backup system. Btw again - I had already planned the backup setup, but never had the money to buy anything..


Lastly, the library you might be looking at here in sPod doesn’t exist anymore.YUP. It had organised album art, artist images, and lyrics. Well, it’s nothing more than a haunting memory now. I’ve officially marked it as ended, though somewhere deep down I know it isn’t.

All I have left from that collection is the library I mapped from YouTube to Last.fm those jsons (SON as in SONY), one by one with Python scripts, plus the metadata and related data—but no actual artwork, LRCs, or audio. The collection had about 70 GB of audio, 2–3 GB of art, and lyrics for all 2,115 songs, including about 1,200 ELRCs with word- and subword-level timing.

ANYWAYS 

“Forward; regardless.”`,
    }, {
      id: 'info-bugs-lag',
      label: 'Bugs & lag',
      detailKind: 'notice',
      detailTitle: 'BUGS & LAGS',
      detail: `Some of you might feel the website is laggy, although I already had multiple sessions for this to make sure it's as lightweight and much compatible as possible.

However, I still have some essentials that are heavy, for e.g. the sPod collection are as JSON files and are 5MB alone which I had to make sure to not load simultaneously on web load as that added insane load.

The blur on home page was super heavy especially on older Androids. I basically cut off all of it from image surface and kept minimum of it.

However, testing on Firefox (non-Chromium browser) loaded it slow and felt laggy (kinda heavy to scroll through)—could be bug, could be blur rendering issue—well, I'm not pro with it, thus even after heavy reduction in blur and stuff, the slight lagginess in Firefox is there for homepage.

Other than this, well my phone is my sole device to work with & test for, and it's super smooth in here (though it's quite nice device regd. performance, so can't say about others).

And thus, on older devices, the blur & multiple assets (primarily images) might be a problem.

Then the non-standard displays too can be a problem, although I checked multiple device simulators and common device ratios for in my Acode viewer.

Laptops—standard, UHD, 4K—these were I optimised for as desktop, mobiles in standard ratio—reference would be mine 1080 × 2436 pixels (2.256:1).

Well, I went a step further to check for iPhone duo—it looked great, except for single display screen which well was Safari browser yet it's not full screen. So no problem on my end.

Also, some features like sPod's haptic feedback aren't available for everyone. I checked on an older Android and it wasn't available there. Just so you know, I thought of a lot of this, but well, I can't do it for all devices one by one.

Except lagginess—which mostly is device problem due to load—if you find any edge case or so, especially in sPod which breaks anything, you can report it to me.

And yeah, other than bugs I am open for any suggestion regd. aesthetics/theme.`,
    }],
  };
  const settingsScreen = {
    id: 'settings',
    title: 'Settings',
    items: [
      { id: 'settings-appearance', label: 'Appearance', screen: appearanceScreen },
      { id: 'settings-info', label: 'Info', screen: infoScreen },
    ],
  };
  const docsScreen = {
    id: 'docs',
    title: 'Docs',
    items: SPOD_DOCS.map(({ id, label, file }) => ({ id, label, detail: '', detailKind: 'doc', docFile: file })),
  };
  return {
    id: 'main',
    title: 'sPod',
    items: [
      { id: 'music', label: 'Music', screen: musicScreen },
      { id: 'docs', label: 'Docs', screen: docsScreen },
      { id: 'settings', label: 'Settings', screen: settingsScreen },
    ],
  };
}
