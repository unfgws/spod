# sPod

sPod started as the music player on [Misfit](https://addme-saurb.pages.dev/misfit/), a page on my site. I wanted something that felt a bit more like using an old iPod than browsing another music list, so I built one around the click wheel.

I'm pulling it out of Misfit so it can live on its own, and so other people can use it on their own sites.

The player here is the same one from Misfit, including its three appearances, the little decorations on the pink one, the opening track and the full music library. The code has been adjusted so it no longer expects Addme's folder structure or Astro page to be around.

## What it does

- Navigate the library with the click wheel, touch gestures or keyboard.
- Browse artists, albums and tracks.
- Play linked YouTube sources, seek and change volume.
- Switch between pink, dark and light appearances.
- Use browser media controls where the browser supports them.
- Keep the music catalogue and playback mappings in JSON files.

The pink appearance is selected on a fresh visit. Your selection is saved in the browser.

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

The current opening track is loaded first. Choosing **View my full library** loads the complete catalogue.

## Project layout

- `index.html` — standalone page
- `src/` — player logic and device markup
- `styles/` — player and page styles
- `assets/` — decorations used by the player
- `data/` — catalogue and playback JSON

## Credits and licence

The player code is released under the Apache License 2.0. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE).

The GIF decorations were carried over from the original Misfit version. Their separate asset-credit note is in [ASSET-CREDITS.md](./ASSET-CREDITS.md); the code licence should not be taken as a claim that every third-party asset has the same licence.

If you build on sPod, keep the licence and copyright notices with the files you redistribute. I'd also appreciate a mention and a link back to this repository.
