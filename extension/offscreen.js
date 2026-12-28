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
// What an AI app gets for one search: it reads them all and picks.
const TOP_YOUTUBE = 20;
const TOP_LINKEDIN = 10;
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
  if (message.type === "answer-search") {
    work(async () => {
      try {
        sendResponse({ saves: await search(message.query, message.source) });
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
// Loaded by the first search: preparing new saves doesn't need it.
let reranker;

async function embedNew() {
  const embed = await model;
  const db = await vectors;
  // One page embeds at a time; see the lock in search.js.
  await navigator.locks.request("embedding", async () => {
    const saves = await ask({ type: "embed-get-saves" });
    await embedSaves(embed, db, saves, (keys) => ask({ type: "embed-mark", keys }));
  });
}

// First the same search as the search page's: see run() in search.js. Then the
// reranker reorders the closest RERANK of each source, so more of the good ones
// are among the few that are sent. `source` is "youtube", "linkedin" or "all".
async function search(query, source) {
  const loading = (reranker ??= loadReranker());
  loading.catch(() => {}); // reported below, where it is awaited
  const embed = await model;
  const { data } = await embed(`query: ${query.trim()}`, { pooling: "mean", normalize: true });
  const store = (await vectors).transaction("vectors").objectStore("vectors");
  const [keys, stored, saves] = await Promise.all([idb(store.getAllKeys()), idb(store.getAll()), ask({ type: "embed-get-saves" })]);
  const wanted = (save) => source === "all" || save.source === source;
  const ranked = keys
    .map((key, i) => ({ key, save: saves[key], vector: stored[i] }))
    .filter(({ save }) => save && wanted(save))
    .map(({ key, save, vector }) => ({ key, save, ...best(data, vector) }))
    .sort((a, b) => b.score - a.score);
  // An empty list would tell the AI app you have nothing saved.
  if (!ranked.length && Object.values(saves).some(wanted)) throw new Error("Your saves are still being prepared for search");
  const rerank = await loading;
  const top = async (source, count) => {
    const closest = ranked.filter(({ save }) => save.source === source).slice(0, RERANK);
    if (!closest.length) return [];
    const scores = await rerank(query.trim(), closest.map(rerankText));
    closest.forEach((result, i) => (result.rerank = scores[i]));
    return closest.sort((a, b) => b.rerank - a.rerank).slice(0, count).map(forApp);
  };
  return [...(await top("youtube", TOP_YOUTUBE)), ...(await top("linkedin", TOP_LINKEDIN))];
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
