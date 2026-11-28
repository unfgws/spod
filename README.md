# sPod

sPod started as for display of my music library (offline) [Misfit](https://addme-saurb.pages.dev/misfit/), a page on my site,coz putting it as whole player website didn't make sense, so I just umatched my archives metadata to youtube and made this..  .

I'm pulling it out of Misfit so it can be an independent page of its own and organised if someone wanna use it with their content onand one same path they can..

<p align="center">
  <img src="./assets/screenshots/spod-pink.jpg" alt="sPod in its pink appearance on a phone" width="30%">
  <img src="./assets/screenshots/spod-library.jpg" alt="Close-up of the artist list on sPod" width="66%">
</p>

## What it does

- Navigate the library with the click wheel, touch gestures or keyboard.
- Browse artists, albums and tracks.
- Play linked YouTube sources, seek and change volume.
- Switch between pink, dark and light appearances.
- Use browser media controls where the browser supports them.
- Keep the music catalogue and playback mappings in JSON files.

The pink appearance is selected on a fresh visit. Your selection is saved in the browser.

## Planned for future
 i have tonns of ideas but bs exams won't lemme do anything. anyways here are some;

 Develop it to fully fetch for any music on youtube.
 add connector to play from various sources.
 More themes - yeah Symfonium was actual goal btw at one point.
 
## Run it locally

sPod is plain HTML, CSS and JavaScript. There is no build step or package installation.

From the repository folder, start a local static server:

```sh
python -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

Opening `index.html` directly with a `file://` URL won't work reliably because the player loads its JSON files with fetch.

## Use it on another website

The simplest option is an iframe:

```html
<iframe
  src="https://your-domain.example/spod/"
  title="sPod music player"
  loading="lazy"
  width="100%"
  height="760"
  style="border:0"
></iframe>
```

You can also host the repository's files in a subdirectory of your own site. Keep the folder structure intact and serve it over HTTP or HTTPS.

## Your own music library

The player reads its catalogue and playback information from the JSON files in `data/`:

| File | What it contains |
| --- | --- |
| `autoplay-track.json` | The track shown when the player first opens |
| `library-catalog.json` | The full music catalogue |
| `lyric-classifications.json` | Lyric availability and classifications |
| `youtube-links.json` | Confirmed YouTube playback links |
| `youtube-link-candidates.json` | Candidate links |
| `youtube-link-approvals.json` | Approval and verification information |

These files are my current Misfit library, not placeholder data. Replace them with your own catalogue and mappings when setting up your copy. Keep the expected JSON structure; the player uses those fields to build its menus and playback sources.

Using your own opening track? Also change `defaultTrackId` in `src/controller.js` and the "Loading Paheli…" message in `src/spod.js`.

The current opening track is loaded first. Choosing **View my full library** loads the complete catalogue.

## Project layout

- `index.html` — standalone page
- `src/` — player logic and device markup
- `styles/` — player and page styles
- `assets/` — decorations used by the player
- `data/` — catalogue and playback JSON

## Credits and licence

The player code is released under the Apache License 2.0. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE).

The GIF decorations were carried over from the original Misfit version and well are randomly taken from internet so gifs aren't something I own copyright for.. Their separate asset-credit note is in [ASSET-CREDITS.md](./ASSET-CREDITS.md); the code licence should not be taken as a claim that every third-party asset has the same licence.

If you build on sPod, keep the licence and copyright notices with the files you redistribute. I'd also appreciate a mention and a link back to this repository.
