// The invisible page background.js opens after an import, and when an AI app
// searches. It embeds every save that has no vector yet and answers searches,
// then asks to be closed so the model's memory is freed. An offscreen page
// can only use chrome.runtime, so the saves come from background.js and the
// `embedded` flags go back to it.
import { loadModel, embedSaves, openVectors, idb, pieces } from "./embed.js";
import { best } from "./rank.js";

// How long the model stays loaded after a search. An AI app often searches
// several times in a row; loading takes under a second, but the model holds
// hundreds of MB, so it isn't kept for a question that may never come.
const KEEP_MS = 15 * 1000;
// What an AI app gets for one search: it reads them all and picks.
const TOP_YOUTUBE = 20;
const TOP_LINKEDIN = 10;
const EXCERPT = 500; // characters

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
  if (message.type === "answer-search") {
    work(async () => {
      try {
        sendResponse({ saves: await search(message.query) });
      } catch (error) {
        sendResponse({ error: error.message });
      } finally {
        keepUntil = Date.now() + KEEP_MS;
      }
    });
    return true; // keeps the reply channel open until the search finishes
  }
});

const model = loadModel();
const vectors = openVectors();
work(embedNew);

async function embedNew() {
  const embed = await model;
  const db = await vectors;
  // One page embeds at a time; see the lock in search.js.
  await navigator.locks.request("embedding", async () => {
    const saves = await ask({ type: "embed-get-saves" });
    await embedSaves(embed, db, saves, (keys) => ask({ type: "embed-mark", keys }));
  });
}

// The same search as the search page's: see run() in search.js.
async function search(query) {
  const embed = await model;
  const { data } = await embed(`query: ${query.trim()}`, { pooling: "mean", normalize: true });
  const store = (await vectors).transaction("vectors").objectStore("vectors");
  const [keys, stored, saves] = await Promise.all([idb(store.getAllKeys()), idb(store.getAll()), ask({ type: "embed-get-saves" })]);
  const ranked = keys
    .map((key, i) => ({ save: saves[key], vector: stored[i] }))
    .filter(({ save }) => save)
    .map(({ save, vector }) => ({ save, ...best(data, vector) }))
    .sort((a, b) => b.score - a.score);
  // An empty list would tell the AI app you have nothing saved.
  if (!ranked.length && Object.keys(saves).length) throw new Error("Your saves are still being prepared for search");
  const top = (source, count) => ranked.filter(({ save }) => save.source === source).slice(0, count).map(forApp);
  return [...top("youtube", TOP_YOUTUBE), ...top("linkedin", TOP_LINKEDIN)];
}

// A save as an AI app sees it. A post has no title, so its author stands in,
// and its excerpt is the piece that matched best.
function forApp({ save, piece }) {
  const isPost = save.type === "post";
  const text = isPost ? pieces(save.text)[piece] ?? save.text : save.description || "";
  return {
    source: save.source,
    title: isPost ? `Post by ${save.author}` : save.title || save.url,
    link: save.url,
    excerpt: text.length > EXCERPT ? `${text.slice(0, EXCERPT).trimEnd()}…` : text,
  };
}
