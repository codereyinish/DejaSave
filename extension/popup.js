// The small panel that opens when you click the SaveAndRead icon.
// It closes as soon as a new tab opens, so it hands the work to background.js.

const list = document.getElementById("list");
const filter = document.getElementById("filter");
const summary = document.getElementById("summary");

// The line beside the Import button: how many videos are imported, or what
// just happened.
function say(message, kind = "") {
  summary.textContent = message;
  summary.className = kind;
}

// YouTube · LinkedIn: shows that source's side of the popup.
const tabs = [...document.querySelectorAll("[data-tab]")];
for (const tab of tabs) {
  tab.addEventListener("click", () => {
    for (const t of tabs) {
      t.setAttribute("aria-pressed", t === tab);
      document.getElementById(t.dataset.tab).classList.toggle("off", t !== tab);
    }
  });
}

// Opens the search page in its own tab; you type there, where the model
// stays loaded.
document.getElementById("search").addEventListener("click", () => {
  chrome.tabs.create({ url: "search.html" });
});

// Re-reads your Playlists page and checks the imported playlists whose count
// changed, all in background tabs, so the popup stays open and shows progress.
const refresh = document.getElementById("refresh");
refresh.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "refresh-playlists" });
});

// Refresh's progress, shown in the button itself, from the import state
// background.js keeps in chrome.storage.session. When a Refresh ends, with
// or without new videos, it reads "✓ Refreshed" for 3 seconds.
const REFRESHED_MS = 3000;
let wasRefreshing = false;
function showRefresh(state = {}) {
  const icon = refresh.querySelector(".icon");
  const label = refresh.querySelector(".label");
  if (state.refresh) {
    refresh.className = "running";
    refresh.disabled = true;
    icon.textContent = "↻";
    label.textContent = state.urls
      ? `Finding new videos… ${state.done + 1} of ${state.urls.length}`
      : "Finding new videos…";
    wasRefreshing = true;
  } else if (wasRefreshing || state.refreshed) { // refreshed: reopened after a Refresh with nothing to check
    refresh.className = "done";
    icon.textContent = "✓";
    label.textContent = "Refreshed";
    wasRefreshing = false;
    setTimeout(() => {
      refresh.className = "";
      refresh.disabled = false;
      icon.textContent = "↻";
      label.textContent = "Refresh";
    }, REFRESHED_MS);
  }
}

// The green button: it loads your playlists the first time, then imports the
// ticked ones. While either runs, it turns into Stop.
const importButton = document.getElementById("import");
let importing = false;
function showImport(state) {
  showRefresh(state);
  importing = Boolean(state?.tabId);
  importButton.textContent = importing ? "Stop" : playlists.length ? "Import" : "Load my playlists";
  importButton.className = importing ? "danger" : "primary";
}

// Your playlists, as last read from YouTube. Ticks are saved the moment
// you click, so nothing is lost when the popup closes.
const { playlists = [], chosen = [], saves = {}, dailyCheck = false } = await chrome.storage.local.get(["playlists", "chosen", "saves", "dailyCheck"]);
const ticked = new Set(chosen);

// "Check ticked playlists daily": off until you turn it on. background.js
// reads it each day before importing anything.
const daily = document.getElementById("daily");
daily.checked = dailyCheck;
daily.addEventListener("change", () => chrome.storage.local.set({ dailyCheck: daily.checked }));
// A playlist counts as imported once any save lists it. Saves keep playlist
// names, not ids, so rows are matched by name.
const imported = new Set(Object.values(saves).flatMap((s) => s.playlists || []));

// No longer offered, since Refresh finds new videos too. Shown only to people
// who had turned it on, so they can still turn it off.
document.getElementById("daily-row").hidden = !dailyCheck;

const all = document.getElementById("all");
// Nothing to filter or tick until the playlists are loaded.
for (const id of ["filter", "refresh", "list"]) document.getElementById(id).hidden = !playlists.length;
for (const id of ["youtube-hint", "youtube-picture"]) document.getElementById(id).hidden = playlists.length > 0;

for (const p of playlists) {
  const row = document.createElement("label");
  row.dataset.name = p.name.toLowerCase();
  row.title = p.name;

  const box = document.createElement("input");
  box.type = "checkbox";
  box.value = p.id;
  box.checked = ticked.has(p.id);
  box.addEventListener("change", update);

  const thumb = document.createElement("img");
  thumb.className = "thumb";
  thumb.alt = "";
  thumb.loading = "lazy"; // only load covers as you scroll to them
  if (p.thumb) thumb.src = p.thumb;

  const name = document.createElement("span");
  name.className = "name";
  name.textContent = p.name;

  const count = document.createElement("span");
  count.className = "count";
  count.textContent = p.count === null ? "" : p.count.toLocaleString();

  row.append(box, thumb, name);
  if (imported.has(p.name)) {
    const mark = document.createElement("span");
    mark.className = "imported";
    mark.textContent = "imported";
    row.append(mark);
  }
  row.append(count);
  list.append(row);
}

const boxes = () => [...list.querySelectorAll("input:not(#all)")];
const visible = (box) => !box.closest("label").hidden;

function update() {
  const selected = boxes().filter((b) => b.checked);
  document.getElementById("playlist-count").textContent =
    `${selected.length.toLocaleString()} of ${playlists.length.toLocaleString()} selected`;
  showImported();
  showAll();
  chrome.storage.local.set({ chosen: selected.map((b) => b.value) });
}

// How many videos are imported, kept up to date while an import runs.
async function showImported() {
  const { saves = {} } = await chrome.storage.local.get("saves");
  const n = Object.values(saves).filter((s) => s.source === "youtube").length;
  say(`${n.toLocaleString()} ${n === 1 ? "video" : "videos"} imported`);
  document.getElementById("youtube-reset").hidden = !n && !playlists.length;
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.saves) showImported();
});
showImported();

// "All playlists" is ticked when every row is, and shows a dash for some.
// Like its click, it only counts the rows the filter is showing.
function showAll() {
  const shown = boxes().filter(visible);
  const on = shown.filter((b) => b.checked).length;
  all.checked = on > 0 && on === shown.length;
  all.indeterminate = on > 0 && on < shown.length;
}

filter.addEventListener("input", () => {
  const text = filter.value.toLowerCase();
  for (const row of list.querySelectorAll("label:not(#all-row)")) row.hidden = !row.dataset.name.includes(text);
  showAll();
});

all.addEventListener("change", () => {
  boxes().filter(visible).forEach((b) => (b.checked = all.checked));
  update();
});

// Imports the ticked playlists one by one in a new tab, or stops the import.
importButton.addEventListener("click", () => {
  if (importing) {
    chrome.runtime.sendMessage({ type: "stop-import" });
    say("Stopped. Imports are kept.");
    return;
  }
  if (!playlists.length) {
    chrome.runtime.sendMessage({ type: "refresh-playlists" });
    return;
  }
  const ids = boxes().filter((b) => b.checked).map((b) => b.value);
  if (!ids.length) {
    say("Tick at least one playlist.", "error");
    return;
  }
  chrome.runtime.sendMessage({ type: "import-selected", ids });
});

if (playlists.length) update();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && changes.import) showImport(changes.import.newValue);
});
chrome.storage.session.get("import").then(({ import: state }) => showImport(state));

// Shown only if fetching the videos' descriptions failed.
const details = document.getElementById("details");
async function showDetails() {
  const { enrichError } = await chrome.storage.local.get("enrichError");
  details.hidden = !enrichError;
  details.textContent = `Couldn't fetch video details: ${enrichError}`;
}
chrome.storage.onChanged.addListener(showDetails);
showDetails();

// The LinkedIn tab: a picture of where to click until posts are imported,
// then how many there are and the newest ones, each opening on LinkedIn. All
// of them are on the search page; these show that the import worked.
const NEWEST = 20;
const SAVED_POSTS_URL = "https://www.linkedin.com/my-items/saved-posts/";
document.getElementById("linkedin-open").addEventListener("click", () => {
  chrome.tabs.create({ url: SAVED_POSTS_URL });
});

const postList = document.getElementById("post-list");
async function showPosts() {
  const { saves = {}, linkedinImportedAt } = await chrome.storage.local.get(["saves", "linkedinImportedAt"]);
  const posts = Object.values(saves)
    .filter((s) => s.source === "linkedin")
    .sort((a, b) => (b.published || "").localeCompare(a.published || ""));
  const some = posts.length > 0;
  document.getElementById("hint").hidden = some;
  document.getElementById("picture").hidden = some;
  for (const id of ["posts", "last-import", "linkedin-reset"]) document.getElementById(id).hidden = !some;
  const links = posts.filter((s) => s.type === "link").length;
  document.getElementById("linkedin-summary").textContent =
    `${(posts.length - links).toLocaleString()} posts${links ? `, ${links.toLocaleString()} links` : ""} imported`;
  document.getElementById("last-import").textContent =
    linkedinImportedAt ? `Last import: ${dayOf(new Date(linkedinImportedAt))}` : "";
  document.getElementById("linkedin-label").textContent = some ? "Import more" : "Open LinkedIn";
  postList.replaceChildren(...posts.slice(0, NEWEST).map(postRow));
}

// A post shows its author and first line; a saved link its title and website.
function postRow(save) {
  const isPost = save.type === "post";
  const row = document.createElement("a");
  row.className = "post";
  row.href = save.url;
  row.target = "_blank";
  const name = document.createElement("b");
  name.textContent = (isPost ? save.author : save.title) || save.url;
  const line = document.createElement("span");
  line.textContent = (isPost ? save.text.trim().split("\n")[0] : save.site) || "";
  const body = document.createElement("div");
  body.append(name, line);
  row.append(body);
  if (save.published) {
    const day = document.createElement("time");
    // Read as local midnight, so the day doesn't shift with the time zone.
    day.textContent = dayOf(new Date(`${save.published}T00:00`));
    row.append(day);
  }
  return row;
}

// "today", "12 Dec", or "12 Dec 2024" for another year.
function dayOf(date) {
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return "today";
  const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year });
}

chrome.storage.onChanged.addListener((changes) => {
  if (changes.linkedinImportedAt) showPosts();
});
showPosts();

// Reset, on each tab: forgets everything imported from that source, after
// asking. YouTube also forgets the list of playlists, so another account's
// can be loaded. Nothing changes on YouTube or LinkedIn.
for (const source of ["youtube", "linkedin"]) {
  const reset = document.getElementById(`${source}-reset`);
  const usual = reset.closest(".foot");
  const confirm = document.getElementById(`${source}-confirm`);
  const ask = (asking) => {
    usual.hidden = asking;
    confirm.hidden = !asking;
  };
  reset.addEventListener("click", async () => {
    const { saves = {} } = await chrome.storage.local.get("saves");
    const n = Object.values(saves).filter((s) => s.source === source).length;
    const what = `${source === "youtube" ? "video" : "post"}${n === 1 ? "" : "s"}`;
    confirm.querySelector(".question").textContent = n ? `Remove ${n === 1 ? "" : "all "}${n.toLocaleString()} ${what}?` : "Clear this list?";
    ask(true);
  });
  confirm.querySelector(".cancel").addEventListener("click", () => ask(false));
  confirm.querySelector(".danger").addEventListener("click", async () => {
    await chrome.runtime.sendMessage({ type: "reset", source });
    if (source === "youtube") return location.reload();
    await showPosts();
    ask(false);
  });
}

// The AI apps switch. On signs in, so the AI apps you connect can search your
// saves; off forgets the sign-in, so turning it on again lets you choose
// another account. background.js does the work; the switch moves once it's done.
const connect = document.getElementById("connect");
connect.addEventListener("change", () => {
  chrome.runtime.sendMessage({ type: connect.checked ? "connect" : "disconnect" });
  connect.checked = !connect.checked;
});

async function showConnection() {
  const { card, connectError } = await chrome.storage.local.get(["card", "connectError"]);
  const { unreachable, modelsProgress } = await chrome.storage.session.get(["unreachable", "modelsProgress"]);
  const state = document.getElementById("connect-state");
  connect.checked = Boolean(card);
  state.textContent = !card || unreachable ? "Connect AI apps"
    : modelsProgress != null ? `Setting up… ${Math.floor(modelsProgress * 100)}%`
    : "AI apps connected";
  document.getElementById("connect-error").textContent =
    card && unreachable ? "Can't reach the server. Trying again every minute."
    : !card && connectError ? `Couldn't connect: ${connectError}`
    : "";
}
chrome.storage.onChanged.addListener(showConnection);
showConnection();
