import { buildSpodMenu } from "./spod-catalogue.js";
import { buildPlaybackSourceMap } from "./youtube-playback-source.js";
import { mountIpod } from "./controller.js";

const dataRoot = new URL("../data/", import.meta.url);
const status = document.querySelector("#spod-status");
const statusMessage = status?.querySelector("[data-spod-message]");
const retryButton = status?.querySelector("[data-spod-retry]");
const deviceHost = document.querySelector("#spod-device");
let shellHtml = null;
let controller = null;
let loading = false;
let fullLibraryLoaded = false;

async function fetchJson(file) {
  const response = await fetch(new URL(file, dataRoot));
  if (!response.ok) throw new Error(`Could not load ${file}`);
  return response.json();
}
function setStatus(message, retry = false) {
  if (statusMessage) statusMessage.textContent = message;
  if (retryButton) retryButton.hidden = !retry;
  if (status) status.hidden = false;
}
async function getShellHtml() {
  if (shellHtml) return shellHtml;
  const response = await fetch(new URL("./device.html", import.meta.url));
  if (!response.ok) throw new Error("Could not load the sPod player.");
  shellHtml = await response.text();
  return shellHtml;
}
function mountOrReplaceMenu(menu, playbackSources, onLoadLibrary) {
  if (!deviceHost) throw new Error("The sPod player container is missing.");
  if (controller) {
    controller.replaceLibrary(menu, playbackSources);
    return;
  }
  const shellDocument = new DOMParser().parseFromString(shellHtml, "text/html");
  const device = shellDocument.querySelector("[data-ipod]");
  const menuData = device?.querySelector("[data-ipod-menu-data]");
  if (!device || !menuData) throw new Error("The sPod player markup is incomplete.");
  menuData.textContent = JSON.stringify({ menu, playbackSources })
    .replace(/[<>&]/g, (character) => ({ "<": "\\u003c", ">": "\\u003e", "&": "\\u0026" })[character]);
  deviceHost.replaceChildren(document.importNode(device, true));
  controller = mountIpod(deviceHost.querySelector("[data-ipod]"), { onLoadLibrary });
  if (!controller) throw new Error("The sPod player could not start.");
}
async function loadAutoplayTrack() {
  if (loading || controller) return;
  loading = true;
  setStatus("Loading Paheli for autoplay…");
  try {
    const [startup, markup] = await Promise.all([fetchJson("autoplay-track.json"), getShellHtml()]);
    const menu = buildSpodMenu({ tracks: [startup.track] }, startup.lyricClassifications);
    const artistsScreen = menu.items.find((item) => item.id === "music")?.screen?.items
      ?.find((item) => item.id === "artists")?.screen;
    if (artistsScreen) artistsScreen.items.push({ id: "view-full-library", label: "View my full library", action: "load-library" });
    const playbackSources = { [startup.track.id]: startup.playbackSource };
    shellHtml = markup;
    mountOrReplaceMenu(menu, playbackSources, loadFullLibrary);
    if (status) status.hidden = true;
  } catch (error) {
    setStatus("The opening track couldn’t load. Retry sPod or open the full library.", true);
    console.error("sPod autoplay track failed to initialize:", error);
  } finally {
    loading = false;
  }
}
async function loadFullLibrary() {
  if (loading || fullLibraryLoaded) return;
  loading = true;
  setStatus("Loading the full sPod library…");
  try {
    const [catalogue, lyricClassifications, youtubeLinks, youtubeCandidates, youtubeApprovals, markup] = await Promise.all([
      fetchJson("library-catalog.json"), fetchJson("lyric-classifications.json"),
      fetchJson("youtube-links.json"), fetchJson("youtube-link-candidates.json"),
      fetchJson("youtube-link-approvals.json"), getShellHtml(),
    ]);
    const menu = buildSpodMenu(catalogue, lyricClassifications);
    const playbackSources = buildPlaybackSourceMap({ catalogue, youtubeLinks, candidateData: youtubeCandidates, verificationOverlay: youtubeApprovals });
    shellHtml = markup;
    mountOrReplaceMenu(menu, playbackSources, loadFullLibrary);
    fullLibraryLoaded = true;
    if (status) status.hidden = true;
  } catch (error) {
    setStatus(controller ? "The player is ready, but the full library couldn’t load. Retry." : "The sPod library couldn’t load. Retry to try again.", true);
    console.error("sPod full library failed to load:", error);
  } finally {
    loading = false;
  }
}
retryButton?.addEventListener("click", () => {
  if (controller) loadFullLibrary();
  else loadAutoplayTrack();
});
loadAutoplayTrack();
