// The search page: embeds any saves still missing a vector, then ranks your
// saves by how close in meaning they are to what you type.
import { embedSaves, openVectors, putVectors, idb, pieces } from "./embed.js";
import { best, dot } from "./rank.js";

const text = document.getElementById("text");
const button = document.getElementById("search");
const status = document.getElementById("status");
const results = document.getElementById("results");
const more = document.getElementById("more");
const sources = document.getElementById("sources");
const progress = document.getElementById("progress");
const bar = document.getElementById("bar");

// The status line: what the page is doing now, green once something is done.
function say(message, kind = "") {
  status.textContent = message;
  status.className = kind;
}

// The bar under the tabs, filled to `share` (0 to 1). finishBar() fills it
// and fades it out.
function fillBar(share) {
  progress.hidden = false;
  progress.classList.remove("fade");
  bar.style.width = `${Math.round(share * 100)}%`;
}
function finishBar() {
  bar.style.width = "100%";
  progress.classList.add("fade");
  setTimeout(() => (progress.hidden = true), 600);
}

// Nothing imported: say so with links to the two imports, and go no further, so
// the model isn't downloaded for nothing. The page starts over as soon as the
// first saves arrive.
if (!Object.keys((await chrome.storage.local.get("saves")).saves || {}).length) {
  const nothing = document.getElementById("nothing");
  nothing.hidden = false;
  status.hidden = true;
  // Loads your playlists, as the popup does; you then pick them in the popup.
  document.getElementById("import-youtube").addEventListener("click", (e) => {
    e.preventDefault();
    chrome.runtime.sendMessage({ type: "refresh-playlists" });
  });
  const explain = async () => {
    const { playlists = [] } = await chrome.storage.local.get("playlists");
    if (playlists.length) {
      nothing.querySelector("span").textContent =
        "Your playlists are loaded: click the DejaSave icon, tick the ones you want and click Import.";
    }
  };
  chrome.storage.onChanged.addListener((changes) => {
    if (Object.keys(changes.saves?.newValue || {}).length) location.reload();
    if (changes.playlists) explain();
  });
  explain();
  await new Promise(() => {}); // never ends: the rest of the page doesn't run
}

// The model runs in worker.js, a second thread, so the page never waits on
// it. embed() has the model's own shape, texts in and { data, dims } out,
// so embedSaves() and the search use it as before. The options are the
// worker's own: mean pooling, normalized.
const worker = new Worker("worker.js", { type: "module" });
// If the worker can't start, say so, rather than "Loading the model…" forever.
worker.onerror = (e) => {
  progress.hidden = true;
  say(`Couldn't load the model: ${e.message || "the worker could not start"}`, "error");
};
const waiting = new Map(); // request id → its promise's resolve and reject
let nextId = 0;
const embed = (input) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, input });
  });

// Loading: the bar slides while the model loads from the browser's cache;
// the first time, while it downloads, it fills with the percentage so far.
const files = new Map(); // file → { loaded, total } bytes
say("Loading the search model…");
progress.hidden = false;
progress.classList.add("loading");
await new Promise((ready) => {
  worker.onmessage = ({ data }) => {
    if (data.ready) {
      progress.classList.remove("loading");
      return ready();
    }
    if (data.failed) {
      progress.hidden = true;
      return say(`Couldn't load the model: ${data.failed}`, "error");
    }
    if (data.progress) {
      const p = data.progress;
      if (p.status === "progress" && p.total) {
        files.set(p.file, { loaded: p.loaded, total: p.total });
        const all = [...files.values()];
        const share = all.reduce((sum, f) => sum + f.loaded, 0) / all.reduce((sum, f) => sum + f.total, 0);
        progress.classList.remove("loading");
        fillBar(share);
        say(`Downloading the search model (first time only)… ${Math.round(share * 100)}%`);
      }
      return;
    }
    const { resolve, reject } = waiting.get(data.id);
    waiting.delete(data.id);
    data.error ? reject(new Error(data.error)) : resolve(data);
  };
});
button.disabled = false;

// Saves and their vectors, read once embedding is done so each search
// doesn't reload them. A search during embedding reads what is stored so far.
let library = null;
const TOP = 10; // results shown at a time
// The last search's saves, split by source, each best first.
let ranked = { linkedin: [], youtube: [] };
let source = "linkedin"; // the tab shown: "linkedin" or "youtube"
let lastQuery = null; // the last search's vector, to find each post's answer
const db = await openVectors();

button.addEventListener("click", run);
more.addEventListener("click", showMore);
text.addEventListener("keydown", (e) => e.key === "Enter" && run());

// LinkedIn · YouTube: shows that source's ranking from the last search.
// Nothing is searched again; a new search keeps the chosen tab.
sources.addEventListener("click", (e) => {
  const choice = e.target.closest("button");
  if (!choice) return;
  source = choice.dataset.source;
  for (const b of sources.children) b.setAttribute("aria-pressed", b === choice);
  results.replaceChildren();
  showMore();
});

// Saves from the last import are usually embedded already, by the
// invisible page background.js opens; this catches any it missed. The lock
// is shared by every page of the extension: if that page is still embedding,
// this waits for it, then finds nothing left, instead of doing the same saves.
await moveEmbeddingsOffSaves();
await navigator.locks.request("embedding", embedMissing);
library = await loadLibrary();

// Each search gets a number; a search started meanwhile makes it stop, so
// an older, slower search never draws over a newer one.
let searches = 0;

// Opened from the popup's search box: run what was typed there.
const q = new URLSearchParams(location.search).get("q");
if (q) {
  text.value = q;
  run();
}

// Saves still missing a vector are embedded first, with the bar filling as
// they go; then a green tick says search is ready.
async function embedMissing() {
  const { saves = {} } = await chrome.storage.local.get("saves");
  const count = await embedSaves(embed, db, saves, markEmbedded, (finished, total) => {
    say("Getting your new saves ready for search…");
    fillBar(finished / total);
  });
  if (!progress.hidden) finishBar();
  say(count ? "✓ All saves ready" : "✓ Ready to search", "done");
}

// Re-read saves just before writing, so a playlist stored meanwhile isn't lost.
// The lock is the one background.js changes the saves under.
async function markEmbedded(keys) {
  await navigator.locks.request("saves", async () => {
    const { saves: latest = {} } = await chrome.storage.local.get("saves");
    for (const key of keys) if (latest[key]) latest[key].embedded = true;
    await chrome.storage.local.set({ saves: latest });
  });
}

// One-time clean-up: earlier versions kept the numbers on each save or under
// an `embeddings` key in chrome.storage.local. Move them into IndexedDB.
async function moveEmbeddingsOffSaves() {
  const { saves = {}, embeddings = {} } = await chrome.storage.local.get(["saves", "embeddings"]);
  const keys = Object.keys(saves).filter((k) => saves[k].embedding);
  const entries = [
    ...Object.entries(embeddings),
    ...keys.map((k) => [k, saves[k].embedding]),
  ].map(([key, numbers]) => [key, Float32Array.from(numbers)]);
  if (!entries.length) return;
  await putVectors(db, entries);
  for (const key of keys) {
    saves[key].embedded = true;
    delete saves[key].embedding;
  }
  await chrome.storage.local.set({ saves });
  await chrome.storage.local.remove("embeddings");
}

async function loadLibrary() {
  const { saves = {} } = await chrome.storage.local.get("saves");
  const store = db.transaction("vectors").objectStore("vectors");
  const [keys, vectors] = await Promise.all([idb(store.getAllKeys()), idb(store.getAll())]);
  return { saves, vectors: new Map(keys.map((key, i) => [key, vectors[i]])) };
}

async function run() {
  if (!text.value.trim()) return;
  const id = ++searches;
  button.classList.add("busy");
  say("Reading your question…");
  // e5 was trained with a prefix: "query: " for what you search with,
  // "passage: " for what gets searched. Leaving it out lowers accuracy.
  const input = `query: ${text.value.trim()}`;
  // mean pooling: one vector per token, averaged into one for the whole text.
  // normalize: scale it to length 1, so comparing two texts is a plain dot product.
  const output = await embed(input, { pooling: "mean", normalize: true });
  const query = output.data;
  if (id !== searches) return;
  lastQuery = query;

  // Score every embedded save by its dot product with the query: closer to 1
  // means closer in meaning. Keep them all, best first, split into one
  // ranking per source, and show TOP at a time.
  const { saves, vectors } = library ?? (await loadLibrary());
  say(`Comparing with ${vectors.size.toLocaleString()} saves…`);
  await new Promise(requestAnimationFrame); // let that line show first
  const all = [...vectors]
    .filter(([key]) => saves[key])
    .map(([key, vector]) => ({ save: saves[key], ...best(query, vector) }))
    .sort((a, b) => b.score - a.score);
  ranked = {
    linkedin: all.filter(({ save }) => save.source === "linkedin"),
    youtube: all.filter(({ save }) => save.source === "youtube"),
  };

  results.replaceChildren();
  showMore();
  button.classList.remove("busy");
}

// After a search, how many of each source were ranked.
function summary() {
  const { linkedin, youtube } = ranked;
  return `✓ Ranked ${linkedin.length.toLocaleString()} LinkedIn saves and ${youtube.length.toLocaleString()} videos by meaning`;
}

// Adds the next TOP results below the ones shown, from the open tab's ranking.
function showMore() {
  const next = ranked[source].slice(results.children.length, results.children.length + TOP);
  const rows = next.map(({ save, score }) => resultRow(save, score));
  results.append(...rows);
  for (const row of rows) row.fit?.();
  more.hidden = results.children.length >= ranked[source].length;
  markAnswers(next, rows);
}

// In each post shown, marks the sentence that best answers the search: the
// sentences of the post's best piece are embedded now, for the rows on screen
// only, in one batch, and scored against the query like the posts were.
// It runs after the rows are drawn, so the results don't wait for it.
async function markAnswers(next, rows) {
  const query = lastQuery;
  const posts = next.map((result, i) => ({ ...result, row: rows[i] })).filter(({ save }) => save.type === "post");
  const sentences = posts.map(({ save, piece }) => sentencesOf(pieces(save.text)[piece] ?? save.text));
  if (!sentences.flat().length) return say(summary(), "done");
  say("Finding the answer in each post…");
  const output = await embed(sentences.flat().map((s) => `passage: ${s}`), { pooling: "mean", normalize: true });
  const size = output.dims[1];
  let r = 0;
  posts.forEach(({ row, score: pieceScore }, j) => {
    let top = -Infinity;
    let answer = null;
    for (const sentence of sentences[j]) {
      const score = dot(query, output.data.subarray(r * size, ++r * size));
      if (score > top) [top, answer] = [score, sentence];
    }
    // Marked only if that sentence matches the search better than its whole
    // piece does: a question about a detail has one sentence that says it,
    // while a topic is spread over the piece, and its "best" sentence is
    // just a short line full of the query's words ("Save this for your AI
    // engineering journey"), so nothing is marked.
    if (answer && top > pieceScore) row.markAnswer(answer);
  });
  if (query === lastQuery) say(summary(), "done");
}

// A piece's sentences: cut after ". ", "! " or "? " and at line breaks, so
// each list item is its own. Bits under 6 words ("1.", "Run it: Inference,
// evaluation") are too short to be an answer and are left out.
function sentencesOf(text) {
  return text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 6);
}

// One result: the video's thumbnail and title, linking to the video on its
// own (not inside a playlist), its channel, and the score.
function resultRow(save, score) {
  if (save.source === "linkedin") return linkedinRow(save, score);
  const row = document.createElement("li");

  const thumbLink = document.createElement("a");
  thumbLink.href = save.url;
  thumbLink.target = "_blank";
  const thumb = document.createElement("img");
  thumb.className = "thumb";
  thumb.alt = "";
  thumb.src = `https://i.ytimg.com/vi/${save.id}/mqdefault.jpg`;
  thumbLink.append(thumb);

  const title = document.createElement("a");
  title.className = "title";
  title.href = save.url;
  title.target = "_blank";
  title.textContent = save.title || save.url;

  const channel = document.createElement("div");
  channel.className = "channel";
  channel.textContent = save.channel;

  const body = document.createElement("div");
  body.className = "body";
  body.append(title, channel);

  const value = document.createElement("span");
  value.className = "score";
  value.textContent = score.toFixed(2);

  row.append(thumbLink, body, value);
  return row;
}

// A LinkedIn result, as a card like the ones in Claude. LinkedIn doesn't let an
// extension show its own embedded post, so this is the text we saved: a post's
// author, day and paragraphs, each keeping its own line breaks. A long
// post is cut short; a click opens it, and another closes it. The sentence that best answers the search is marked; if it is out of sight, it
// is quoted below. A saved link shows its title and its website.
function linkedinRow(save, score) {
  const isPost = save.type === "post";
  const row = document.createElement("li");
  row.className = "linkedin";

  const value = document.createElement("span");
  value.className = "score";
  value.textContent = score.toFixed(2);

  const title = document.createElement("a");
  title.className = "title";
  title.href = save.url;
  title.target = "_blank";
  title.textContent = (isPost ? save.author : save.title) || save.url;

  const channel = document.createElement("div");
  channel.className = "channel";
  channel.textContent = isPost ? dayOf(save.published) : save.site;

  const body = document.createElement("div");
  body.className = "body";
  body.append(value, title, channel);

  const link = document.createElement("a");
  link.className = "open";
  link.href = save.url;
  link.target = "_blank";
  link.textContent = isPost ? "Open on LinkedIn ↗" : "Open ↗";

  const foot = document.createElement("footer");
  foot.append(link);
  row.append(body, foot);
  if (!isPost) return row;

  const post = document.createElement("div");
  post.className = "post";
  body.append(post);
  const words = document.createElement("div");
  words.className = "words";
  const quote = document.createElement("p");
  quote.className = "answer";
  post.append(words, quote);

  const toggle = document.createElement("button");
  foot.prepend(toggle);
  const flip = () => {
    row.classList.toggle("opened");
    row.fit();
    row.scrollIntoView({ block: "nearest" });
  };
  toggle.addEventListener("click", flip);
  // Anywhere on the post works too, except its links and while selecting text.
  body.addEventListener("click", (e) => {
    if (row.classList.contains("long") && !e.target.closest("a") && getSelection().isCollapsed) flip();
  });

  // Once the card is on the page, and after each change: whether the text is
  // longer than the card, and if so whether the answer needs quoting.
  row.fit = () => {
    const opened = row.classList.contains("opened");
    quote.hidden = true;
    const long = opened || words.scrollHeight > words.clientHeight;
    row.classList.toggle("long", long);
    toggle.hidden = !long;
    toggle.textContent = opened ? "Show less" : "Show all";
    const mark = words.querySelector("mark");
    quote.hidden = !mark || opened || mark.getBoundingClientRect().bottom <= words.getBoundingClientRect().bottom;
  };
  const write = (answer) => {
    words.replaceChildren(...save.text.split(/\n\s*\n/).map((t) => {
      const p = document.createElement("p");
      fill(p, t.trim(), answer);
      return p;
    }));
  };
  row.markAnswer = (answer) => {
    write(answer);
    quote.replaceChildren();
    fill(quote, answer, answer);
    row.fit();
  };
  write();
  return row;
}

// A paragraph's text, with the answer in it marked like a highlighter pen.
function fill(p, text, answer) {
  const at = answer ? text.indexOf(answer) : -1;
  if (at < 0) {
    p.textContent = text;
    return;
  }
  const mark = document.createElement("mark");
  mark.textContent = answer;
  p.append(text.slice(0, at), mark, text.slice(at + answer.length));
}

// "2024-05-17" as "17 May 2024". Read as local midnight, so the day
// doesn't shift with the time zone.
function dayOf(date) {
  return new Date(`${date}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
