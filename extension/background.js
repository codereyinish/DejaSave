// The extension's own script. It never sees page content directly;
// it receives messages from the popup and from youtube.js or linkedin.js running in a tab.

importScripts("connect.js"); // signIn, signOut, getCard
importScripts("live.js"); // joinRoom, leaveRoom

const PLAYLISTS_URL = "https://www.youtube.com/feed/playlists";

// How long the "done" strip stays visible before the tab closes or moves on.
const DONE_PAUSE_MS = 2000;
// After Refresh switches you back, wait for the tab to settle before
// reopening the popup; "✓ Refreshed" then stays this long.
const POPUP_PAUSE_MS = 300;
const REFRESHED_MS = 3000;

// The tab we opened for an import. Visiting a playlist on your own
// does not start an import; only a tab opened from the popup does.
// Kept in chrome.storage.session rather than a variable: Chrome stops this
// script after ~30 seconds without events, and a long import outlasts that.
const getImport = async () => (await chrome.storage.session.get("import")).import || {};
const setImport = (state) => chrome.storage.session.set({ import: state });

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // "↻ Refresh" in the popup: open your Playlists page to list them, then
  // check the imported playlists whose count changed for new videos. The
  // Playlists page must be in front: YouTube only loads more playlists as a
  // visible page scrolls. Once read, you're back on the tab you were on, and
  // the checks run in the background. refresh marks the state so the popup
  // can show "Finding new videos…".
  if (message.type === "refresh-playlists") {
    chrome.tabs.query({ active: true, currentWindow: true }).then(([current]) => {
      chrome.tabs.create({ url: PLAYLISTS_URL }, (tab) => {
        setImport({ tabId: tab.id, refresh: true, returnTo: current?.id });
      });
    });
  }

  // The AI apps switch in the popup. Done here because the popup closes
  // when the sign-in window opens; the outcome is kept for the popup to show.
  if (message.type === "connect") {
    chrome.storage.local.set({ connectError: "" }) // what went wrong last time
      .then(signIn)
      .then(() => sendResponse()) // the search page waits for the sign-in
      .then(joinRoom)
      .then(prepareModels)
      .catch((error) => chrome.storage.local.set({ connectError: error.message }).then(() => sendResponse()));
    return true;
  }
  if (message.type === "disconnect") {
    leaveRoom();
    signOut();
  }

  // Then import the ones you ticked, one by one, in a single tab. Once done,
  // you're back on the tab you were on.
  if (message.type === "import-selected") {
    chrome.tabs.query({ active: true, currentWindow: true }).then(([current]) => {
      importPlaylists(message.ids, true, false, current?.id);
    });
  }

  if (message.type === "stop-import") {
    getImport().then((state) => {
      setImport({});
      if (state.tabId) chrome.tabs.remove(state.tabId).catch(() => {});
    });
  }

  if (message.type === "should-import") {
    getImport().then((state) => {
      const isImportTab = sender.tab?.id === state.tabId;
      const progress = state.all && state.urls.length ? `${state.done + 1} of ${state.urls.length}` : undefined;
      sendResponse({ import: isImportTab, all: state.all, progress });
    });
    return true; // keeps the reply channel open until getImport finishes
  }

  // The list of playlists is stored for the popup; the Playlists tab closes.
  // Then each playlist imported before whose count changed is checked for new
  // videos, in a tab in the background, as the daily check does. A video added
  // and one removed leave the count unchanged; Import catches those.
  if (message.type === "playlists-found") {
    Promise.all([chrome.storage.local.get(["playlists", "saves"]), getImport()]).then(async ([{ playlists: old = [], saves = {} }, { returnTo }]) => {
      await chrome.storage.local.set({ playlists: message.playlists });
      if (returnTo) chrome.tabs.update(returnTo, { active: true }).catch(() => {});
      setTimeout(() => chrome.tabs.remove(sender.tab.id).catch(() => {}), DONE_PAUSE_MS);
      const imported = new Set(Object.values(saves).flatMap((s) => s.playlists || []));
      const before = new Map(old.map((p) => [p.id, p.count]));
      const ids = message.playlists
        .filter((p) => imported.has(p.name) && before.get(p.id) !== p.count)
        .map((p) => p.id);
      if (ids.length) importPlaylists(ids, false, true);
      else {
        // Nothing changed: refreshed tells a popup opened now to show "✓ Refreshed".
        await setImport({ refreshed: true });
        setTimeout(async () => (await getImport()).refreshed && setImport({}), REFRESHED_MS);
      }
      // The popup closed when the Playlists page came to the front; reopen it
      // so you see the progress. Chrome refuses when another window has focus.
      if (returnTo) setTimeout(() => chrome.action.openPopup().catch(() => {}), POPUP_PAUSE_MS);
    });
  }

  // None found: a list loaded before is kept, and the popup can try again.
  if (message.type === "no-playlists") setImport({});

  // "Reset" in the popup, which then shows what is left, even if this failed.
  if (message.type === "reset") {
    reset(message.source).finally(() => sendResponse());
    return true;
  }

  // The invisible embedding page asks for the saves, reports which ones now
  // have a vector, and says when it's done so it can be closed.
  if (message.type === "embed-get-saves") {
    chrome.storage.local.get("saves").then(({ saves = {} }) => sendResponse(saves));
    return true;
  }
  if (message.type === "embed-mark") {
    markEmbedded(message.keys).then(() => sendResponse());
    return true;
  }
  // How much of the models is downloaded, 0 to 1, for the popup to show;
  // null once the download has ended.
  if (message.type === "models-progress") chrome.storage.session.set({ modelsProgress: message.share });
  // A question that came in meanwhile keeps it open; it asks again afterwards.
  if (message.type === "embed-done" && !answering) chrome.offscreen.closeDocument().catch(() => {});

  if (message.type === "store-saves") {
    storeSaves(message.items).then((total) => {
      sendResponse({ total });
      setTimeout(() => finishPlaylist(sender.tab.id), DONE_PAUSE_MS);
    });
    return true; // keeps the reply channel open until storeSaves finishes
  }

  // Posts read from your LinkedIn Saved posts page. Unlike a playlist import,
  // the tab is yours and stays open: more posts come as you click
  // "Show more results".
  if (message.type === "store-posts") {
    storeSaves(message.items).then((total) => {
      chrome.storage.local.set({ linkedinImportedAt: Date.now() }); // the popup shows the day
      sendResponse({ total });
      embedNew();
    });
    return true;
  }
});

// Imports the playlists with these ids, one by one, in a single tab.
function importPlaylists(ids, active, refresh = false, returnTo = undefined) {
  const urls = ids.map((id) => `https://www.youtube.com/playlist?list=${id}`);
  chrome.tabs.create({ url: urls[0], active }, (tab) => {
    setImport({ tabId: tab.id, all: true, urls, done: 0, refresh, returnTo });
  });
}

// Once a day, import the playlists you ticked, in a tab in the background.
// Playlists imported before only read their new videos at the top, so this
// takes seconds. Skipped while another import is running, and unless you
// turned on "Check ticked playlists daily" in the popup: off by default, so
// nothing is read that you didn't ask for.
const CHECK_ALARM = "check-new-videos";
chrome.alarms.get(CHECK_ALARM).then((alarm) => {
  if (!alarm) chrome.alarms.create(CHECK_ALARM, { periodInMinutes: 24 * 60 });
});
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== CHECK_ALARM || (await getImport()).tabId) return;
  const { chosen = [], dailyCheck = false } = await chrome.storage.local.get(["chosen", "dailyCheck"]);
  if (dailyCheck && chosen.length) importPlaylists(chosen, false);
});

// Closing the import tab by hand also stops the import.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  if ((await getImport()).tabId === tabId) setImport({});
});

// After a playlist is stored: in "All my playlists", go to the next one;
// otherwise close the tab.
async function finishPlaylist(tabId) {
  const state = await getImport();
  if (state.all && state.tabId === tabId) {
    state.done += 1;
    openNext(state);
  } else {
    if (state.tabId === tabId) await setImport({});
    chrome.tabs.remove(tabId).catch(() => {}); // already closed if the import was stopped
    enrich();
  }
}

// Loads the next playlist into the import tab, or closes it after the last one.
async function openNext(state) {
  const url = state.urls[state.done];
  if (url) {
    await setImport(state);
    chrome.tabs.update(state.tabId, { url });
  } else {
    await setImport({});
    await goBack(state);
    chrome.tabs.remove(state.tabId).catch(() => {});
    enrich();
  }
}

// After an import: back to the tab you started it from, with the popup open
// again to show how many videos are in. If you moved to another tab meanwhile,
// you stay there.
async function goBack({ tabId, returnTo }) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!returnTo || !tab?.active) return;
  await chrome.tabs.update(returnTo, { active: true }).catch(() => {});
  setTimeout(() => chrome.action.openPopup().catch(() => {}), POPUP_PAUSE_MS);
}

// Every change to the saves goes through here, one at a time: each reads all of
// them and writes all of them back, so two at once would undo each other, and
// a reset could see its deleted saves return. search.js takes the same lock.
function changeSaves(change) {
  return navigator.locks.request("saves", async () => {
    const { saves = {} } = await chrome.storage.local.get("saves");
    change(saves);
    await chrome.storage.local.set({ saves });
    return saves;
  });
}

// Forgets everything imported from "youtube" or "linkedin". A running YouTube
// import is stopped first, so it can't add more.
async function reset(source) {
  if (source === "youtube") {
    const { tabId } = await getImport();
    await setImport({});
    if (tabId) await chrome.tabs.remove(tabId).catch(() => {});
  }
  await changeSaves((saves) => {
    for (const key of Object.keys(saves)) if (saves[key].source === source) delete saves[key];
  });
  await chrome.storage.local.remove(source === "youtube" ? ["playlists", "chosen", "enrichError"] : ["linkedinImportedAt"]);
  await chrome.storage.session.remove("ranking"); // the last search may list them
  // The invisible page may be busy embedding what was just removed. Close it,
  // unless it is answering a search, and let it start again on what is left.
  if (!answering) {
    await chrome.offscreen.closeDocument().catch(() => {});
    await chrome.storage.session.set({ modelsProgress: null });
  }
  await deleteVectors(source);
  embedNew();
  prepareModels();
}

// embed.js keeps the vectors in IndexedDB, under the saves' own keys.
function deleteVectors(source) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("saveandread", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("vectors");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("vectors", "readwrite");
      tx.objectStore("vectors").delete(IDBKeyRange.bound(`${source}:`, `${source}:\uffff`));
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}

// Saves live in chrome.storage.local, keyed by "source:id", so importing
// the same video twice updates it instead of adding a copy. A video found
// in several playlists keeps every playlist name. A video whose title is
// unchanged keeps what enrichment and embedding added, so re-importing a
// playlist only fetches and embeds the videos that are new or renamed.
// A LinkedIn post has no title or playlist: it keeps its embedding while
// its text is unchanged.
async function storeSaves(items) {
  const saves = await changeSaves((saves) => {
    for (const item of items) {
      const key = `${item.source}:${item.id}`;
      const playlists = new Set([...(saves[key]?.playlists || []), ...(item.playlists || [])]);
      const old = saves[key];
      const kept = old && old.title === item.title && old.text === item.text ? old : {};
      saves[key] = { ...kept, ...item, playlists: [...playlists] };
    }
  });
  return Object.keys(saves).length;
}

// The playlist page has no descriptions, so they come from the YouTube Data API,
// with the extension's own key, or one saved in the popup by an earlier version: 50 videos per request, 1 unit each of
// the 10,000 free units a day. Each save gains description, tags, language,
// published and seconds, and is marked enriched so it is never asked for again.
// Deleted or private videos come back empty; they are marked enriched too.
const VIDEOS_API = "https://www.googleapis.com/youtube/v3/videos";
// The extension's own key, so details come without the user making one. It
// is readable in the extension's files, so it is restricted to the YouTube
// Data API in the console; all users share its 10,000 free units a day.
const EXTENSION_KEY = "AIzaSyA_J-xnHPAVbB-5oZPV409G8IjbQ-T6z_c";
const BATCH = 50;
let enriching = null; // one run at a time; a second call waits for the first

function enrich() {
  enriching ??= runEnrich().then(embedNew).finally(() => (enriching = null));
  return enriching;
}

async function runEnrich() {
  const { youtubeKey: userKey, saves = {} } = await chrome.storage.local.get(["youtubeKey", "saves"]);
  const youtubeKey = userKey || EXTENSION_KEY; // a key saved blank is "", which a default would keep
  const ids = Object.values(saves)
    .filter((s) => s.source === "youtube" && !s.enriched)
    .map((s) => s.id);

  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = ids.slice(i, i + BATCH);
    const url = `${VIDEOS_API}?part=snippet,contentDetails&id=${batch.join(",")}&key=${youtubeKey}`;
    const response = await fetch(url);
    const body = await response.json();
    if (!response.ok) {
      // Bad key, API not enabled, or quota used up: say why and stop.
      await chrome.storage.local.set({ enrichError: body.error?.message || `HTTP ${response.status}` });
      return;
    }
    const found = new Map(body.items.map((v) => [v.id, v]));

    await changeSaves((latest) => {
      for (const id of batch) {
        const save = latest[`youtube:${id}`];
        if (!save) continue;
        const video = found.get(id);
        if (video) {
          save.description = video.snippet.description || "";
          save.tags = video.snippet.tags || [];
          save.language = video.snippet.defaultAudioLanguage || video.snippet.defaultLanguage || "";
          save.published = video.snippet.publishedAt.slice(0, 10);
          save.seconds = toSeconds(video.contentDetails.duration);
          save.embedded = false; // embedded from its title alone until now: redo it with the description
        }
        save.enriched = true;
      }
    });
    await chrome.storage.local.set({ enrichError: "" });
  }
}

// After an import, and enrichment if there is a key, embed new saves in an invisible page:
// the model can't run here, since Chrome stops this script after ~30
// seconds without events, and embedding many saves takes minutes.
// Only one such page can be open; if it already is, it is told to look again.
async function embedNew() {
  const { saves = {} } = await chrome.storage.local.get("saves");
  if (!Object.values(saves).some((s) => !s.embedded)) return;
  if (!(await openInvisiblePage())) askInvisiblePage({ type: "embed-new" }).catch(() => {});
}

// Returns whether it opened one; false if it was open already.
function openInvisiblePage() {
  return chrome.offscreen
    .createDocument({ url: "offscreen.html", reasons: ["WORKERS"], justification: "Runs the embedding model on new saves and on searches from your AI apps" })
    .then(() => true, () => false);
}

// The page may still be loading its scripts, so a message nobody received is
// sent again, for up to 5 seconds.
async function askInvisiblePage(message) {
  for (let tries = 0; ; tries++) {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch (error) {
      if (tries === 25) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

// The two models an AI app's search needs, as embed.js names them. The library
// keeps each in this cache once it has fully downloaded.
const MODELS = ["Xenova/multilingual-e5-small", "Xenova/ms-marco-MiniLM-L-6-v2"];
async function modelsReady() {
  const cache = await caches.open("transformers-cache");
  const found = await Promise.all(MODELS.map((name) =>
    cache.match(`https://huggingface.co/${name}/resolve/main/onnx/model_quantized.onnx`)));
  return found.every(Boolean);
}

// Downloads the models (~141 MB) when AI apps are turned on, so the first
// search doesn't have to wait for them.
async function prepareModels() {
  if (!(await chrome.storage.local.get("card")).card) return; // sign-in was cancelled
  if (await modelsReady()) return;
  await openInvisiblePage();
  // Not awaited: a failed download isn't a failed sign-in, and the next search tries again.
  askInvisiblePage({ type: "prepare-models" }).catch(() => {});
}

// An error the AI app should pass on as it is: there is nothing to search yet.
const notReady = (message) => Object.assign(new Error(message), { notReady: true });

// Says at once why a search can't work yet, rather than after loading the models.
async function checkReady(source) {
  const { saves = {} } = await chrome.storage.local.get("saves");
  const wanted = Object.values(saves).filter((save) => source === "all" || save.source === source);
  if (!wanted.length) {
    throw notReady(`Reply with exactly this text and nothing else. Don't open or offer to open YouTube or LinkedIn in a browser instead:\n${await nextStep(source)}`);
  }
  if (!(await modelsReady())) {
    await prepareModels();
    throw notReady("DejaSave is still setting up. Don't open or offer to open YouTube or LinkedIn in a browser instead. Reply with only this: DejaSave is getting ready. Ask me again in a minute.");
  }
}

// With nothing imported, what to do next, from where you are now. Names the
// tabs and buttons as the popup and the LinkedIn page show them.
async function nextStep(source) {
  if (source === "linkedin") {
    return "Nothing has been imported from LinkedIn yet.\n1. In Chrome, click the DejaSave icon and choose the \"LinkedIn\" tab.\n2. Click \"Open LinkedIn\". Your saved posts open.\n3. There, click the green \"Import saved posts\" button and scroll down through your posts.\n4. Ask me again.";
  }
  if ((await getImport()).all) return "Your videos are importing now. Ask me again when it finishes.";
  const { playlists = [] } = await chrome.storage.local.get("playlists");
  if (playlists.length) {
    return `Your playlists are loaded (${playlists.length}), but none are imported yet.\n1. In Chrome, click the DejaSave icon and choose the "YouTube" tab.\n2. Tick the playlists you want and click "Import".\n3. Ask me again when it finishes.`;
  }
  return "Nothing has been imported yet.\n1. In Chrome, click the DejaSave icon and choose the \"YouTube\" tab.\n2. Click \"Load my playlists\".\n3. Tick the playlists you want and click \"Import\".\n4. Ask me again when it finishes.";
}

// For under the first results: how many playlists weren't searched because
// they aren't imported, leaving out empty ones. Undefined when there are none,
// or an import is running.
async function playlistTip() {
  if ((await getImport()).all) return;
  const { playlists = [], saves = {} } = await chrome.storage.local.get(["playlists", "saves"]);
  const imported = new Set(Object.values(saves).flatMap((s) => s.playlists || []));
  const left = playlists.filter((p) => !imported.has(p.name) && p.count).length;
  if (!left) return;
  const count = (n) => `${n} YouTube playlist${n === 1 ? "" : "s"}`;
  const done = playlists.filter((p) => imported.has(p.name)).length;
  const line = done
    ? `This is what I found in the ${count(done)} you've imported. You have ${left} more. Import ${left === 1 ? "it" : "them"} in DejaSave to search wider.`
    : `You have ${count(left)} not imported yet. Import ${left === 1 ? "it" : "them"} in DejaSave to search wider.`;
  return `Once per chat, end your answer with exactly this line: ${line}`;
}

// For when a search has no LinkedIn posts left to show. How many you saved
// isn't known, so it can't say how many are missing: the number LinkedIn shows
// beside them counts only the first ones it loads.
async function linkedinTip() {
  const { saves = {} } = await chrome.storage.local.get("saves");
  const posts = Object.values(saves).filter((save) => save.source === "linkedin").length;
  if (!posts) return;
  return `Once per chat, end your answer with exactly this text:\nI searched the ${posts} LinkedIn post${posts === 1 ? "" : "s"} you've imported. Make sure that's all of them:\n1. In Chrome, click the DejaSave icon and choose the "LinkedIn" tab.\n2. Click "Import more". Your saved posts open.\n3. There, click the green "Import saved posts" button and scroll down until no more posts load, clicking "Show more results" when it appears.\n4. Ask me again.`;
}

// What to send along with the results: the playlists left to import with the
// first page, and how to import more LinkedIn posts with the last one.
async function importTip(source, page, more) {
  const playlists = source !== "linkedin" && page === 1 ? await playlistTip() : undefined;
  return playlists ?? (source === "youtube" || more ? undefined : linkedinTip());
}

// The saves an AI app picked, with everything their cards show. Ones that no
// longer exist are left out.
async function detailsOf(ids) {
  const { saves = {} } = await chrome.storage.local.get("saves");
  return ids.filter((id) => Object.hasOwn(saves, id)).map((id) => {
    const save = saves[id];
    const shared = { id, source: save.source, type: save.type, title: save.title || save.url, link: save.url };
    if (save.source === "youtube") return { ...shared, videoId: save.id, channel: save.channel };
    if (save.type === "post") return { ...shared, title: `Post by ${save.author}`, author: save.author, published: save.published, text: save.text };
    return { ...shared, site: save.site };
  });
}

// A search from an AI app, passed on by live.js. The model runs in the
// invisible page, which stays open a little for the next search. The order of
// the last query is kept here, since that page closes and can't use storage:
// page 2 and 3 are read from it, without ranking again. YouTube and LinkedIn
// are kept side by side, so asking for one doesn't lose the other.
let answering = 0;
async function answerSearch(query, source, page) {
  answering += 1;
  try {
    await checkReady(source);
    const kept = page > 1 ? await keptRanking(query) : {};
    await openInvisiblePage();
    const answer = await askInvisiblePage({ type: "answer-search", query, source, page, kept });
    if (!answer?.saves) throw new Error(answer?.error || "The extension couldn't search");
    // Read again: a search of the other source may have finished meanwhile.
    await chrome.storage.session.set({ ranking: { ...(await keptRanking(query)), ...answer.ranked, query } });
    return { saves: answer.saves, more: answer.more, tip: await importTip(source, page, answer.more) };
  } finally {
    answering -= 1;
  }
}

// { query, youtube, linkedin }, with only the sources searched so far, or {}
// if the last query was another one.
async function keptRanking(query) {
  const { ranking } = await chrome.storage.session.get("ranking");
  return ranking?.query === query ? ranking : {};
}

async function markEmbedded(keys) {
  await changeSaves((latest) => {
    for (const key of keys) if (latest[key]) latest[key].embedded = true;
  });
}

// "PT1H8M53S" → 4133
function toSeconds(duration) {
  const [, d = 0, h = 0, m = 0, s = 0] = duration.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || [];
  return ((+d * 24 + +h) * 60 + +m) * 60 + +s;
}
