// The invisible page background.js opens after an import, and when an AI app
// searches. It embeds every save that has no vector yet and answers searches,
// then asks to be closed so the model's memory is freed. An offscreen page
// can only use chrome.runtime, so the saves come from background.js and the
// `embedded` flags go back to it.
import { loadModel, loadReranker, embedSaves, openVectors, idb, pieces } from "./embed.js";
import { best } from "./rank.js";

// How long the model stays loaded after a search. An AI app often searches
// several times in a row; loading takes under a second, but the model holds
// hundreds of MB, so it isn't kept for a question that may never come.
const KEEP_MS = 15 * 1000;
// What an AI app gets for page 1, 2 and 3 of a search, as positions in the
// ranking: it reads them all and picks.
const PAGES = {
  youtube: [[0, 20], [20, 30], [30, 40]],
  linkedin: [[0, 10], [10, 20]],
};
const EXCERPT = 500; // characters
// How many of each source's closest saves the reranker reorders.
const RERANK = 50;

const ask = (message) => chrome.runtime.sendMessage(message);

let working = 0;
let keepUntil = 0;
let closeTimer;
// Runs one job, then asks to be closed once nothing is left to do.
async function work(job) {
  clearTimeout(closeTimer);
  working += 1;
  try {
    return await job();
  } finally {
    working -= 1;
    if (!working) closeTimer = setTimeout(() => ask({ type: "embed-done" }), Math.max(0, keepUntil - Date.now()));
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "embed-new") work(embedNew);
  if (message.type === "prepare-models") work(prepareModels);
  if (message.type === "answer-search") {
    work(async () => {
      try {
        sendResponse(await search(message));
      } catch (error) {
        sendResponse({ error: error.message });
      } finally {
        keepUntil = Date.now() + KEEP_MS;
      }
    });
    return true; // keeps the reply channel open until the search finishes
  }
});

// How much of the two models is downloaded, sent on only while prepareModels()
// runs. Only their weights count: the small files finish first and would show 100%.
const files = new Map(); // model → { loaded, total } bytes
let reporting = false;
let lastShare = 0;
function onDownload(p) {
  if (p.status !== "progress" || !p.total || !p.file.endsWith(".onnx")) return;
  files.set(p.name, { loaded: p.loaded, total: p.total });
  if (!reporting || files.size < 2) return;
  const all = [...files.values()];
  const share = all.reduce((sum, f) => sum + f.loaded, 0) / all.reduce((sum, f) => sum + f.total, 0);
  // Whole percents only, and never backwards when another file starts.
  if (Math.floor(share * 100) <= Math.floor(lastShare * 100)) return;
  lastShare = share;
  ask({ type: "models-progress", share });
}

const model = loadModel(onDownload);
const vectors = openVectors();
work(embedNew);
// Loaded by the first search: preparing new saves doesn't need it.
let reranker;

// Downloads both models before the first search needs them.
async function prepareModels() {
  reporting = true;
  try {
    await Promise.all([model, (reranker ??= loadReranker(onDownload))]);
  } finally {
    reporting = false;
    ask({ type: "models-progress", share: null });
  }
}

async function embedNew() {
  const embed = await model;
  const db = await vectors;
  // One page embeds at a time; see the lock in search.js.
  await navigator.locks.request("embedding", async () => {
    const saves = await ask({ type: "embed-get-saves" });
    await embedSaves(embed, db, saves, (keys) => ask({ type: "embed-mark", keys }));
  });
}

// One page of a search, and whether another is left. `source` is "youtube",
// "linkedin" or "all". `kept` holds the rankings background.js still has from
// page 1; a source missing from it is ranked now, and returned in `ranked`.
async function search({ query, source, page, kept }) {
  const saves = await ask({ type: "embed-get-saves" });
  const sources = source === "all" ? Object.keys(PAGES) : [source];
  const missing = sources.filter((source) => !kept[source]);
  const ranked = missing.length ? await rank(query, missing, saves) : {};
  const ranking = { ...kept, ...ranked };
  const part = (source) => ranking[source]
    .slice(...(PAGES[source][page - 1] ?? [0, 0]))
    .filter(([key]) => saves[key]) // removed since page 1
    .map(([key, piece]) => forApp({ key, save: saves[key], piece }));
  const more = sources.some((source) => ranking[source].length > PAGES[source][page]?.[0]);
  return { saves: sources.flatMap(part), more, ranked };
}

// First the same search as the search page's: see run() in search.js. Then the
// reranker reorders the closest RERANK of each source, so more of the good ones
// are among the few that are sent. `sources` lists the ones to rank.
// Returns each source's order as [key, piece], small enough to keep.
async function rank(query, sources, saves) {
  const loading = (reranker ??= loadReranker(onDownload));
  loading.catch(() => {}); // reported below, where it is awaited
  const embed = await model;
  const { data } = await embed(`query: ${query.trim()}`, { pooling: "mean", normalize: true });
  const store = (await vectors).transaction("vectors").objectStore("vectors");
  const [keys, stored] = await Promise.all([idb(store.getAllKeys()), idb(store.getAll())]);
  const wanted = (save) => sources.includes(save.source);
  const ranked = keys
    .map((key, i) => ({ key, save: saves[key], vector: stored[i] }))
    .filter(({ save }) => save && wanted(save))
    .map(({ key, save, vector }) => ({ key, save, ...best(data, vector) }))
    .sort((a, b) => b.score - a.score);
  // An empty list would tell the AI app you have nothing saved.
  if (!ranked.length && Object.values(saves).some(wanted)) throw new Error("Your saves are still being prepared for search");
  const rerank = await loading;
  const order = async (source) => {
    const closest = ranked.filter(({ save }) => save.source === source).slice(0, RERANK);
    if (!closest.length) return [];
    const scores = await rerank(query.trim(), closest.map(rerankText));
    closest.forEach((result, i) => (result.rerank = scores[i]));
    return closest.sort((a, b) => b.rerank - a.rerank).map(({ key, piece }) => [key, piece]);
  };
  const orders = {};
  for (const source of sources) orders[source] = await order(source);
  return orders;
}

// What the reranker reads of a save: a video's title, channel and the start
// of its description, like e5; a link's title and site; a post's author and
// the piece of it that e5 matched, since a whole post can be longer than the
// reranker reads.
function rerankText({ save, piece }) {
  if (save.type === "post") return `${save.author}\n${pieces(save.text)[piece] ?? save.text}`;
  if (save.type === "link") return `${save.title}\n${save.site}`;
  return [save.title, save.channel, (save.description || "").slice(0, 300)].filter(Boolean).join("\n");
}

// A save as an AI app sees it. A post has no title, so its author stands in,
// and its excerpt is the piece that matched best. The id is how it asks for
// this save again, to show it as a card.
function forApp({ key, save, piece }) {
  const isPost = save.type === "post";
  const text = isPost ? pieces(save.text)[piece] ?? save.text : save.description || "";
  return {
    id: key,
    source: save.source,
    title: isPost ? `Post by ${save.author}` : save.title || save.url,
    link: save.url,
    excerpt: text.length > EXCERPT ? `${text.slice(0, EXCERPT).trimEnd()}…` : text,
  };
}
