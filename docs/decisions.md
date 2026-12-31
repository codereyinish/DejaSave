# Decisions

✅ chosen · ❌ turned down · ⏸ later, if needed — with the one-line reason.

## How do we get the saves?

```
├── Official APIs
│   └── ❌ YouTube's API can't read Watch Later; LinkedIn has none for saved posts
├── Screen recording
│   └── ❌ loses links, error-prone
├── Scrape public LinkedIn pages
│   └── ❌ login walls, blocking, against LinkedIn's terms
└── ✅ Chrome extension reads the pages you're logged in to
    ├── YouTube Watch Later
    │   ├── ❌ read ytInitialData — holds only the first 100 videos
    │   ├── ✅ scroll to the end, then read the page HTML — has all of them
    │   └── ✅ read both row layouts — Liked videos is drawn with YouTube's
    │          newer <yt-lockup-view-model> rows, Watch later with the classic
    │          <ytd-playlist-video-renderer>; reading only one imported 0 likes
    ├── YouTube playlists (named playlists are often the best-curated saves)
    │   ├── ❌ open each video — one page load per video, looks like a bot
    │   ├── ✅ one playlist page at a time, same scroll-and-read
    │   ├── Importing a playlist again
    │   │   ├── ❌ scroll through all of it again — a minute for 1,300 videos to
    │   │   │      find the few new ones
    │   │   ├── ❌ compare video counts — a like and an un-like on the same day
    │   │   │      leave the count unchanged, and YouTube counts videos that
    │   │   │      no longer show, so counts never match the saves
    │   │   ├── ✅ read only the top, where new videos are added (Liked videos
    │   │   │      and Watch later both), and stop after 5 videos in a row
    │   │   │      already saved from it; each check is an id lookup in saves
    │   │   │   ├── ❌ stop at the first saved one — an old video liked again
    │   │   │   │      jumps to the top, above new ones
    │   │   │   └── ✅ no such run in the first rows, a big batch of new videos —
    │   │   │          scroll through everything instead
    │   │   ├── ⏸ notice videos removed from a playlist — needs a full scroll
    │   │   ├── ✅ once a day, the ticked playlists in a background tab —
    │   │   │      new videos arrive without opening anything
    │   │   ├── ❌ ↻ Refresh checks every playlist imported before — one page
    │   │   │      load each, even for playlists with nothing new
    │   │   └── ✅ ↻ Refresh checks the imported playlists whose count changed,
    │   │          the same way — you can't tell which playlist has new videos;
    │   │          a video added and one removed leave the count unchanged,
    │   │          and Import selected catches those
    │   ├── ❌ import all playlists blindly — 223 playlists, mostly gym and recipes
    │   ├── ❌ "Watch Later" and "This playlist" buttons — the checklist already
    │   │      lists Watch later and every playlist of yours, so they repeated it
    │   ├── ✅ a playlist checklist (ticks remembered)
    │   │   ├── ❌ checklist on its own page — one more place to go
    │   │   └── ✅ checklist inside the popup, scrollable, with covers
    │   ├── ✅ covers built from each playlist's first video — YouTube only loads
    │   │      tile images as they scroll into view, so many came back blank
    │   ├── ❌ expand a playlist to peek at its videos — cramped in a popup, and
    │   │      needs youtube.com access; cover + name is enough to recognise one
    │   ├── ✅ Stop button; closing the import tab also stops it
    │   ├── ✅ a video in several playlists = one save listing every playlist name
    │   ├── ✅ Shorts recorded too, tagged type: "short"
    │   │   └── ✅ read only from their grid tiles — the header's Play all
    │   │          button also links to the first Short
    │   └── ✅ multi-playlist imports skip per-playlist downloads — would flood Downloads
    └── LinkedIn saved posts
        ├── ❌ extension scrolls by itself — automation can get accounts restricted
        └── ✅ you scroll, extension only reads — looks like normal browsing
```

## How much access does the extension get?

```
├── ✅ content scripts only on YouTube playlist pages and your Playlists page;
│      saves files like a download link, so no "downloads" permission
└── ✅ "storage" — keeps saves (and later, vectors) inside the extension
```

## Where does the data live?

```
├── ❌ localStorage — belongs to the website the script runs on, and the
│      background worker can't reach it
├── ❌ chrome.storage.sync — follows your Google account, but holds 100 KB
├── ❌ our own server — saves leave your machine, someone pays for hosting
├── ✅ chrome.storage.local → saves — on disk in the Chrome profile, survives
│      quitting Chrome, 10 MB (~1.5 MB with descriptions)
├── ✅ chrome.storage.session → the import in progress — wiped on quit, so an
│      import never restarts by itself
├── ✅ IndexedDB → vectors — stores number arrays as-is; rebuilt from saves
│      if lost, so saves stay the single source of truth
└── ⏸ sync across devices through Google Drive's hidden app folder —
       only once a second device is in use
```

## How are saves held so one can be found by its id?

```
├── ❌ an array of saves — finding one means checking each in turn: O(n)
├── ✅ an object keyed by "source:id" — a hash map: O(1) on average
│   ├── a hash function turns the key's text into a number, always the
│   │      same number for the same text
│   ├── that number modulo the slot count picks a slot in an internal
│   │      array; storing and looking up both go straight to that slot,
│   │      so the time doesn't grow with the number of saves
│   ├── collision — two keys land in one slot; the slot keeps both and
│   │      compares the actual keys, rarely more than one or two
│   └── growing — past ~75% full, everything moves into an array twice the
│          size: one O(n) step, rare, so each insert is O(1) amortized
└── used by: importing a video twice updates it instead of copying it, and
       the planned check for new videos asks "is this id saved?" per video
```

## What does the user get?

```
└── ✅ a search box — type anything, get your saves closest in meaning
```

## How does search find saves by meaning?

```
└── ✅ embedding model
    ├── What text represents a save?
    │   ├── ✅ title + channel — one save = one chunk, no splitting
    │   └── ✅ + start of the description — titles alone are thin
    │       ├── ✅ fetched from the YouTube Data API after each import,
    │       │      50 videos a call, user's own free key (~21 calls for 1,002)
    │       │   ├── ✅ API key — video details are public, so no sign-in
    │       │   ├── ❌ OAuth — only needed for a user's private data
    │       │   ├── ❌ service account — for servers; there is none
    │       │   ├── ✅ key typed into the popup, kept in chrome.storage.local,
    │       │   │      restricted to the YouTube Data API in the console
    │       │   ├── ✅ for now: one shared key inside the extension, used
    │       │   │      when the user has none — almost no user sets up a key,
    │       │   │      and without descriptions search is weak; anyone can read
    │       │   │      the key and use up its quota, so it is restricted to the
    │       │   │      YouTube Data API; a user's own key still comes first
    │       │   ├── ⏸ once there are enough users: a small relay server (e.g. a
    │       │   │      Cloudflare Worker) holds the key, so it isn't in the
    │       │   │      extension; 10,000 free units a day cover ~500,000 videos;
    │       │   │      video ids pass through it, saves and searches stay local
    │       │   ├── ✅ runs when the key is saved and after every import,
    │       │   │      only for saves not yet enriched
    │       │   ├── ✅ deleted or private videos marked enriched too —
    │       │   │      otherwise they'd be asked for on every run
    │       │   ├── ❌ re-importing a save drops its details — every video
    │       │   │      in the playlist is fetched and embedded again, minutes
    │       │   │      of work for a handful of new videos
    │       │   ├── ✅ re-importing keeps a save's details and embedding when
    │       │   │      its title is unchanged — only new or renamed videos are
    │       │   │      fetched and embedded; a description edited under the
    │       │   │      same title keeps its old text
    │       │   └── ⏸ take the title from the API too — would repair a
    │       │          title the page reader gets wrong without a re-import
    │       ├── ❌ open each video page — slow, looks like a bot
    │       ├── ✅ only the first ~300 characters embedded — the rest is
    │       │      mostly links and sponsors, which blur the meaning
    │       └── evaluation compares title only / +300 chars / full description
    ├── Requests like "Hindi, under 20 min"
    │   ├── ❌ leave it to the embedding — it is bad at yes/no facts
    │   ├── ✅ hybrid: the request becomes topic + filters; filters drop
    │   │      saves, the embedding ranks the rest
    │   ├── ✅ language, upload date, length in seconds from the same API call
    │   ├── ⏸ guess language from the title's script when the API leaves it blank
    │   └── ⏸ presenter gender, transcripts — not in any metadata
    ├── ❌ bge-small-en — English only (29 of 982 titles are Hindi/Nepali)
    ├── ❌ all-MiniLM — weaker at search
    ├── ⏸ EmbeddingGemma — more accurate but ~2× the size; backup if e5 misses
    ├── ✅ multilingual-e5-small — trained for search, ~100 languages,
    │      ~120 MB, runs in Chrome: free, private, offline
    └── Where the embeddings live and how matches are found
        ├── ❌ on each save — the popup and background read every save,
        │      and the numbers made each one ~5× heavier
        ├── ❌ under their own key in chrome.storage.local — stored as
        │      text, ~7.7 KB a save, so 1,230 saves passed its 10 MB cap
        ├── ✅ in IndexedDB, as the storage choice above says, by the save's
        │      "source:id" — ~1.5 KB a save; the save gets only
        │      `embedded: true`, which re-importing drops, and a missing
        │      vector is rebuilt, so the numbers always follow the saves
        ├── ❌ only enriched saves are embedded — without a YouTube API
        │      key no video is enriched, so search found none of them
        ├── ✅ every save is embedded, a video without a description from
        │      its title and channel — enrichment drops `embedded`, so it
        │      is redone once the description arrives
        ├── When saves get embedded
        │   ├── ❌ only when the search page opens — new saves wait, and
        │   │      the first search after a big import waits minutes
        │   ├── ❌ in background.js — Chrome stops it after ~30 s idle,
        │   │      and a large run takes minutes
        │   └── ✅ right after an import, in an invisible offscreen page
        │          that closes when done; it has no chrome.storage, so it
        │          gets the saves from background.js by message. The
        │          search page still embeds anything missed, after
        │          waiting on a shared lock (navigator.locks), so the two
        │          pages never embed the same saves at once
        ├── ✅ the query is compared with every save by dot product —
        │      ~1,000 saves take a few milliseconds
        ├── ❌ vector database — its index only pays off at hundreds of
        │      thousands of items, and it needs a server: no longer free,
        │      private or offline
        └── ✅ run the search page's model in a Web Worker — a large
               embedding run froze the page ("Page unresponsive"), since
               the model and the page shared one thread; same model, loaded
               once, same speed, the page just never waits on it
```

## How the LinkedIn import reads posts

Chrome runs `linkedin.js` on the Saved posts page only (`manifest.json`):
```json
"matches": ["https://www.linkedin.com/my-items/saved-posts/*"]
```

**Find posts by their id, not their class.** Class names are hashes the
build regenerates every release. The id attribute's value is the post's
database id, the same every visit.
```js
const POSTS = "[data-chameleon-result-urn]";   // "urn:li:activity:7538…"
```

**Read each post once.** `seen` holds the ids already read on this visit;
the storage key `linkedin:<id>` stops duplicates across visits.
```js
const boxes = [...document.querySelectorAll(POSTS)].filter((box) => !seen.has(postId(box)));
```

**Catch new posts.** The page shows 10, then a "Show more results" button
you click; after ~250 saves it loads more as you scroll instead. Either way
boxes get added, and the observer reads them.
```js
new MutationObserver(readNew).observe(document.body, { childList: true, subtree: true });
```

**One post becomes one save.** The text is the longest `<p>`; the other
holds the post's age. The `<p>` already holds the whole post: "…see more"
only un-hides lines cut off on screen (10 posts read before and after a
click matched), so nothing is clicked.
```js
{ source: "linkedin", id, author, text,
  url: `https://www.linkedin.com/feed/update/urn:li:activity:${id}` }
```

**Two kinds of save.** The urn says which: `urn:li:activity:` is a post;
`urn:li:article:` is a link saved from elsewhere (a PDF, a course page),
whose box holds a title and a website instead of an author and text. Both
are keyed by the number after the last `:`, and get `type: "post"` or
`type: "link"`, like YouTube's `"video"` / `"short"`.

**Date from the id.** A post id holds its creation time: drop its last 22
binary digits and the rest is milliseconds since 1970 (Snowflake-style ids).
```js
new Date(Number(BigInt(id) >> 22n))   // 7538694416564322305 → 2026-12-15
```
A link's id isn't a time (some decode to 2033), so links have no date.

**One bad box can't stop the import.** `reading` is reset in `finally`:
the first version threw on a link's id, stayed "busy", and silently
skipped every batch after it.

**Say when the page changes.** No post boxes after 15 s → the strip reads
"found 0 posts — LinkedIn may have changed this page", not a silent empty
import.

## How LinkedIn posts are cut for search

A YouTube save is a title and the start of a description, a few dozen words.
A LinkedIn post can be up to 3,000 characters, about 680 tokens, and e5 reads
at most 512 at a time; the library silently drops the rest. Embedding only
the first 1,000 characters kept every post inside that limit but made
anything after them unsearchable, often the list or tips the post's opening
promised.

**Cut each post into pieces at its paragraph breaks.** Paragraphs are grouped
into a piece until the next one would pass 1,000 characters (~230 tokens);
a paragraph longer than that is cut at its last sentence end. A recent
benchmark of 36 chunking methods ranked paragraph grouping best, and plain
fixed-size cuts among the worst.
```js
const PIECE = 1000;   // characters, well inside e5's 512 tokens
```

**A post scores as its best piece.** Each piece gets its own vector, kept as a
list under the post's key; the query is compared with each, and the highest
score is the post's. Taking the best passage, rather than the first or the
sum, is the long-standing standard for ranking long documents (Dai & Callan,
2019). Averaging was turned down: it blurs the post's points together again.
```js
{ version: PIECES_VERSION, pieces: [vector, vector, …] }
```

**No overlap between pieces.** Overlap protects sentences a fixed-size cut
slices in half; cutting at paragraphs and sentence ends never does that, so
it would only add repeated text to embed.

**No extra whole-post vector, and no tiny tails.** Every extra vector is one
more chance for a long post to score high by luck, so a last piece under 200
characters ("Follow me 🔔 #AI") joins the one before it.

**Lines of only hashtags or links are left out.** Tags like `#engineer`
pulled unrelated posts into "AI engineer" results and were picked as
answers. The card still shows them.

**Late chunking was turned down.** It gives each piece the context of the
whole post, but needs a long-context model (~3× the download, everything
re-embedded) and custom pooling code, and its gains come from small pieces,
not paragraph-sized ones.

**Changing how posts are cut re-embeds them once.** `PIECES_VERSION` is
stored with each post's vectors; a post stored under an older version is
embedded again, 8 passages per model call so the page stays responsive.

**The answer in a post is found at search time.** For the posts on screen,
the sentences of the best piece are embedded and scored against the query;
one is marked only if it beats its whole piece and has at least 6 words.
Otherwise a topic search marks a short line full of the query's words
("Save this for your AI engineering journey").

## How does Claude know whose extension to ask?

```
├── Telling apart who is asking
│   ├── ❌ IP address — Claude's requests come from Anthropic's servers, not
│   │      the user's computer; a user's IP changes between networks, and
│   │      many people share one
│   ├── ❌ take the email Claude or the extension sends — anyone could claim
│   │      to be someone else and read their searches or send fake results
│   └── ✅ Google sign-in on both sides — Google confirms the email, and
│          neither Claude nor the server ever sees the password
├── Claude's side
│   ├── ✅ sign in once when adding the connector — Claude opens a Google
│   │      window, the server learns the email from Google
│   └── ✅ then a token on every request — the server writes token → email,
│          Claude carries the token; it expires and dies when the connector
│          is removed, so a leaked one does little harm
├── Extension's side
│   └── ✅ sign in once in the extension — the server puts the extension in
│          a room named after that person's Google ID while it stays connected;
│          an email can change, the ID can't
├── Matching the two
│   ├── ✅ same Google account on both sides — the account picked in each
│   │      sign-in is all that is compared; the Claude login and the Chrome
│   │      profile play no part
│   └── ✅ different accounts → Claude is told no extension is signed in as
│          that account
└── ❌ our own user database with passwords — nothing to store about users;
       Google proves identity and saves stay in the extension
```

## How does an AI app search saves that live in the browser?

A search goes: AI app → `search_saves` on the server → the user's room → their
extension, which searches → back the same way.

```
├── Where the saves are searched
│   ├── ❌ on the server, as Notion and Readwise do — works with the browser
│   │      closed, but we would store everyone's saves
│   └── ✅ in the extension — saves stay private; Chrome has to be open
├── Reaching the extension
│   ├── ❌ the server calls it — a browser has no address to call
│   └── ✅ the extension opens a WebSocket and keeps it open
├── Where the AI app's request and the extension meet (they can reach
│   different machines)
│   ├── ❌ the Worker's memory — each machine has its own
│   └── ✅ a Durable Object per user, the "room" — one place, found by Google ID
│       ├── ✅ numbers each question — answers can come back in any order
│       ├── ✅ sleeps between searches while the connection stays open — an
│       │      awake room is billed the whole time
│       ├── ✅ stops waiting after 30 seconds, or at once if the extension leaves
│       └── ✅ two computers connected → asks the one that connected last
├── How the extension signs in
│   ├── ❌ Chrome's getAuthToken — less code, but a second sign-in system, tied
│   │      to Chrome's Google accounts, and it gives a token for Google's
│   │      services when we only need to know who the person is
│   └── ✅ our own sign-in, the one AI apps use, with PKCE
│       ├── ✅ two kinds of token: an AI app's can only search, the extension's
│       │      can only answer — a leaked one can't pose as the other side
│       ├── ✅ a token works for 1 hour and is renewed; signing in again is only
│       │      needed after 30 days unused
│       └── ✅ an on/off switch in the popup — off cancels the token, and is how
│              you change to another Google account
├── Showing the token when the WebSocket opens (browsers can't set an
│   Authorization header there)
│   ├── ❌ in the web address — addresses end up in logs
│   ├── ❌ as the first message — a stranger is connected before we know whose
│   │      room it is
│   ├── ✅ in the list of protocols, as Kubernetes and OpenAI's Realtime API do —
│   │      checked before anything opens
│   └── ⏸ check it again while connected — today a cancelled token's open
│          connection lasts until it closes; the switch closes it itself
├── Staying connected
│   ├── ✅ a ping every 20 seconds — Chrome stops an idle extension after 30
│   └── ✅ after a drop, retry after 1, 2, 4, 8, 16 seconds, then every minute
├── Answering a search
│   ├── ✅ in the invisible page that already embeds new saves — the background
│   │      script can't run the model
│   ├── ✅ the same ranking as the search page, from one shared file
│   ├── ✅ the best 20 videos and 10 LinkedIn saves — the AI app reads them all
│   │      and picks
│   ├── ✅ a reranker (ms-marco-MiniLM, 23 MB) that sorts e5's closest 50 of
│   │      each source first — a good save e5 put at number 34 can reach the top
│   │   ├── LinkedIn's 50 is what the eval tested: over 75 searches its top 10
│   │   │   held more good saves in 27, fewer in 5
│   │   ├── YouTube's own 50 is not tested — the first eval took one 50 from all
│   │   │   saves mixed; separate, so LinkedIn posts can't push videos out
│   │   └── How many processor cores it uses
│   │       ├── ❌ one — about 10 seconds a search
│   │       ├── ❌ eight — slower than four
│   │       └── ✅ half of the computer's cores, 4 at most — the same work split
│   │              up and done at once, on one copy of the model in memory.
│   │              Chrome only lets a page do this when it is kept apart from
│   │              other sites: the two cross_origin entries in manifest.json
│   ├── ✅ the AI app says where to look: YouTube, LinkedIn or both
│   ├── ✅ up to 500 characters of each; for a post, the part that matched best
│   ├── ✅ saves not prepared yet → say so; an empty list would mean "you have
│   │      nothing saved"
│   ├── ✅ "show more" — see "Show more" below
│   │   ├── ❌ send all 100 at once — about 20,000 tokens a search instead of
│   │   │      6,000, by estimate, when the first 30 are usually enough
│   │   ├── ❌ search again for each part — 2.5 seconds to get the same order
│   │   └── ✅ a page number from the AI app, read from the last ranking, kept
│   │          in the browser
│   ├── Keeping token use down — one search of both is about 5,000 tokens, by
│   │   │      estimate from real saves, and stays in the chat
│   │   ├── ⏸ excerpts of 300 characters instead of 500 — about 25% less, but
│   │   │      the AI app picks from them, so it could pick worse
│   │   ├── ❌ one search per question — for a question about landing an AI job,
│   │   │      one combined search found 9 of the 25 posts that three found
│   │   └── ✅ one search per topic, and another page only when the user wants
│   │          more — a hint in the tool's description, not a limit
│   ├── ✅ the AI app writes the search as a short topic with the user's
│   │      details — see "How the AI app words a search" below
│   └── How long the model stays in memory after a search
│       ├── ❌ closed at once — an AI app often searches several times in a row
│       ├── ❌ minutes or an hour — holds about 900 MB to save about 0.6 seconds
│       └── ✅ 15 seconds — an estimate, to check against real searches
└── Naming
    └── ✅ "AI apps", not "Claude" — MCP is an open standard; only Claude has
           been tried so far
```

### The reranker, in code

e5 picks the closest 50 of each source, the reranker scores each of them against
the search, and the best 20 videos and 10 LinkedIn saves are sent
(`extension/offscreen.js`):

```js
const TOP_YOUTUBE = 20;
const TOP_LINKEDIN = 10;
const RERANK = 50;

const closest = ranked.filter(({ save }) => save.source === source).slice(0, RERANK);
const scores = await rerank(query.trim(), closest.map(rerankText));
closest.forEach((result, i) => (result.rerank = scores[i]));
return closest.sort((a, b) => b.rerank - a.rerank).slice(0, count).map(forApp);
```

Share of the good saves that are sent (recall), from the eval:

| | e5 alone | e5 + reranker |
|---|---|---|
| LinkedIn, 10 sent, 48 searches | 81% | 92% |
| All saves mixed, mostly YouTube, 20 sent, 27 searches | 64% | 76% |

Reading fewer than 50 loses some of that: for LinkedIn, 30 gives 86%.

### Show more

The extension never sees the chat, so the AI app has to say which part of the
ranking it wants, in a `page` input on `search_saves`:

| Page | YouTube | LinkedIn |
|---|---|---|
| 1 | 1–20 | 1–10 |
| 2 | 21–30 | 11–20 |
| 3 | 31–40 | none |

The extension also answers whether more is left (`more`). A page number rather
than a cursor, because the saves rarely change in the middle of a chat.

Page 1 runs the reranker and keeps the order; later pages read from it, so no
model runs, and saves imported in between can't shift the pages. Only the last
query is kept, as ids and not the saves themselves. Its YouTube and LinkedIn
orders sit side by side: asking for videos, then posts, then more videos on the
same query ranks each source once (`extension/background.js`):

```js
// ranking: { query, youtube: [["youtube:…", 0], …], linkedin: [["linkedin:…", 2], …] }
// the number is the piece of the post that matched
return ranking?.query === query ? ranking : {};
```

That is about 5 KB for 100 saves (calculated, not measured). It goes in
`chrome.storage.session`, since the invisible page that ranks closes 15 seconds
after a search. If the list is gone or belongs to another query, the extension
searches again and sends the page that was asked for.

Tried in the Claude app: a search for RAG came back as 20, 10 and 10 videos,
then 10 and 10 posts. By Claude's count, 5 of the 7 posts mainly about RAG were
on page 2. Asked "how many", Claude read pages 2 and 3 by itself, because `more` was true. With no
pages left, "show more" made it search a related topic instead.

### The cores, in code

The number is worked out on each user's own computer, and the system decides
which cores do the work (`extension/embed.js`). ONNX Runtime Web's own default is
nearly the same rule:

```js
env.backends.onnx.wasm.numThreads = globalThis.crossOriginIsolated
  ? Math.max(1, Math.min(4, Math.floor(navigator.hardwareConcurrency / 2)))
  : 1;
```

Chrome gives a page several cores only with these two entries
(`extension/manifest.json`):

```json
"cross_origin_embedder_policy": { "value": "require-corp" },
"cross_origin_opener_policy": { "value": "same-origin" }
```

Measured during searches in the extension, on a Mac that reports 8 cores, so the
rule gives 4. Core work adds up what all the cores did; divided by the wait, it
says how many were busy:

| Search | Wait | Core work | Cores busy |
|---|---|---|---|
| Both | 2.4 s | 9.6 s | 4.0 |
| YouTube only | 1.0 s | 3.8 s | 3.7 |
| LinkedIn only | 1.8 s | 6.7 s | 3.8 |

For both, two other searches took 2.5 s and 2.9 s, with 3.9 cores busy. The work
isn't smaller than on one core, where reranking alone took 9.5 s; it is shared.

### How the AI app words a search

e5 and the reranker get the same words, written by the AI app. The `query` field
tells it how (`server/src/index.js`):

```js
query: z.string().describe("One topic in 3 to 6 words, keeping any detail the user gave, like \"free quantization resources\". Leave out \"how to\" and don't write a full question.")
```

Share of the good saves that are sent, from 26 YouTube and 48 LinkedIn searches,
each written in every way:

| Wording | YouTube, 20 sent | LinkedIn, 10 sent |
|---|---|---|
| Short topic, "back pain posture exercises" | 70.5% | 85.4% |
| As a person typed it, short with details | 68.2% | 89.5% |
| Like a title | 67.6% | 90.1% |
| "how to …" | 62.9% | 87.7% |
| Full question | 63.3% | 86.7% |
| Short topic for e5, title for the reranker | 71.6% | 88.7% |
| Two whole searches, short and title, joined | 74.9% | 90.9% |

Longer wordings lose good videos in e5: 74 to 75% of them reach its 50, against
86% for a short topic. On LinkedIn the wording hardly matters to e5, probably
because 50 is a sixth of the 317 saves there. A short topic did worse where it
dropped a detail, such as "free", so the instruction keeps details. That exact
instruction wasn't tested; the nearest is the second row.

Most gaps are small enough to be luck, and Claude wrote the wordings and judged
the saves that had no mark yet.

- ⏸ a second wording for the reranker: 1 to 3 points, no slower, but the AI app
  has to write two
- ⏸ two searches joined: 4 to 6 points, but the reranker's work doubles

Try these if good saves are still missing in real use.

### How long it takes

Time for one search of both sources on an 8-core Mac with all 2,567 saves, the
middle of three runs:

| Step | Time |
|---|---|
| Load the models, only if they had closed | 0.6 s |
| e5 turns the search into a vector | under 0.02 s |
| Read all the saves and their vectors | 0.1 s |
| Compare the search with every save | under 0.01 s |
| The reranker reads 50 videos | 0.8 to 0.9 s |
| The reranker reads 50 LinkedIn saves | 1.6 to 1.8 s |
| **Total, models still loaded** | **2.5 s** |
| **Total, after a break** | **3.5 s** |

With the models loaded, YouTube only took 0.9 s and LinkedIn only 1.7 s. On one
core, in a test page, the reranker alone took 9.5 s for both. The very first
search took 9 to 11 s in a new Chrome that had to download both models. Memory
was about 1 GB, freed 15 seconds after the last search.

**Rethink this when:**

- Searches are slow on an ordinary Windows laptop, which hasn't been tried. Many
  report two cores for each real one, so "half" can be all of them. A time limit
  that falls back to e5's order would keep the search working.
- People want to search with Chrome closed, or from a phone while the computer
  is off. That means storing saves on a server.
- There are more than about 20 browsers open all day. Each sends about 4,300
  pings a day and the free plan allows 100,000 requests; it isn't clear whether
  Cloudflare's 20-messages-count-as-1 rule applies there. The paid plan, from
  $5 a month, does apply it.
- An AI app that isn't Claude can't sign in. The server accepts apps that
  describe themselves at a URL (CIMD), and not the older way of registering
  (DCR).

## How do saves show as cards inside an AI app?

Search results reach an AI app as text, so there are no thumbnails and no "see
more". MCP Apps, an official part of MCP, lets a tool name a web page that the
AI app opens inside the chat. The page draws the cards on the user's screen; the
model never sees it, so the design, pictures and full posts cost no tokens.

```
├── Which saves get a card
│   ├── ❌ cards on search_saves — all 30 results would show, misses included,
│   │      before the model has picked
│   └── ✅ a second tool, show_saves — the model sends the ids of the ones it
│          picked, 8 at most so the cards don't fill the chat
└── What a card is made of, joined by the page inside the chat
    ├── ✅ information from the extension — it has the full LinkedIn posts,
    │      which can't be fetched from the web; the server stores no saves
    ├── ✅ design from the Worker — one page, the same for everyone, styled
    │      like the extension's search page and in the AI app's own colours
    └── ✅ thumbnails from YouTube, by video id, and posts from LinkedIn — the
           only outside addresses the page may load from
```

`show_saves` returns one answer with two readers (`server/src/index.js`). The
model gets a short line, so it doesn't write the list again; the page gets the
saves:

```js
content: [{ type: "text", text: `Showed ${answer.saves.length} saves as cards. Don't list them again` }],
structuredContent: { saves: answer.saves },
```

Three things have to be there before the AI app opens the page: the tool names
its address (`_meta.ui.resourceUri: CARDS`), `registerCards` offers the page at
that address, and the server announces that it uses MCP Apps:

```js
capabilities: { extensions: { "io.modelcontextprotocol/ui": {} } },
```

At first the tool worked in Claude but no cards showed. They did after adding
that announcement and reconnecting the connector. Both were done together, so it
isn't known whether one alone would do; someone with the same problem
[needed both](https://github.com/anthropics/claude-ai-mcp/issues/165), because
Claude keeps the tool list from when the connector was added.

### The LinkedIn cards

Each card is the real post, from LinkedIn's own "Embed this post"
(`server/src/cards/cards.js`). The ids already saved are enough, so nothing is
imported again:

```js
save.link.replace("/feed/update/", "/embed/feed/update/")
```

```
├── What a post looks like
│   ├── ❌ our own card with the text — hard to read, didn't feel like LinkedIn
│   ├── ❌ our own card made to look like LinkedIn's — its brand rules ask
│   │      others not to imitate it
│   ├── ❌ saving author photos — other people's pictures, and a new import
│   └── ✅ LinkedIn's embedded post — photo, links and logo included; the logo
│          is LinkedIn's and can't be changed
├── Layout
│   ├── ❌ 400 × 500 cards — one and a half posts filled the chat
│   └── ✅ 320 × 400, with the post at 90% — two posts and the edge of a third,
│          in one row that scrolls sideways; you scroll inside a post to read
│          a long one
├── When it loads
│   ├── ❌ after a click — an extra step for what you asked to see
│   └── ✅ as soon as its card is on screen, not all eight at once
└── When there is no real post to show
    ├── ✅ the AI app blocks other sites → our card with the saved text
    └── ✅ the post was deleted or made private → LinkedIn's error page shows,
           which can't be told apart from a post, so each card has a
           "Show saved text" button
```

A page may only open other sites it lists (`server/src/cards/index.js`):

```js
csp: { resourceDomains: ["https://i.ytimg.com"], frameDomains: ["https://www.linkedin.com"] }
```

[#40](https://github.com/anthropics/claude-ai-mcp/issues/40) says Claude ignores
`frameDomains`, but on 28 December 2026 a post loaded inside Claude in both
Chrome and Safari. A tab that was open before a deploy keeps the old page until
it is reloaded.

LinkedIn can see when a post loads, as on any site that embeds one. The privacy
page has to say so before release.

**Rethink this when:**

- People often ask for more than 8, or the model shows cards at the wrong times.
- The connector joins Claude's directory. Links could then open without the
  "Open external link" question.

## The look: black, neon green, and the Lookout logo

The extension is always dark, with one accent colour, `#7CFF3A`, for the main
action, the highlighted sentence and "done". The old blue on white looked like a
hobby project next to the store pages of Raindrop, Evernote and Todoist, and the
old icon, a lens in a bookmark in a square, was too busy at 16 pixels.

The logo is a green bookmark with two black eyes on a dark square, looking for
what you saved: one shape and two dots. `icon-small.svg` is the same drawing on whole pixels, for 16 and 32.

```
├── ❌ yellow — a real highlighter colour, but the lime was liked more
├── ❌ a yellower lime, #A6FF1F — closer to Nvidia's green, #76B900
├── ❌ a softer lime, #A3E635, on olive-tinted greys — looked dull
├── ❌ a second green for "done" — too close to the accent to tell apart
└── ❌ following the computer's light or dark setting — two looks to keep up
```

**Rethink this when** people ask for a light version.

## Later: getting Claude to use the connector without being told

Asked "tell me about RAG", Claude answers and doesn't mention the saves. When a
chat starts, the Claude app shows the model only the names of the connector and
its tools. Descriptions come once it looks a tool up, and the server's
`instructions` never arrive
([#1105](https://github.com/anthropics/claude-ai-mcp/issues/1105),
[#93](https://github.com/anthropics/claude-ai-mcp/issues/93), both open in
December 2026).

```
├── ❌ users paste a rule into their own Claude settings — nobody will
├── ❌ the "Tools already loaded" setting — made no difference in #1105's test
├── ⏸ a connector name that says what is inside, such as "SaveAndRead saved
│      videos and posts" — in that test, use went from 31% to 66% of chats
├── ⏸ a skill, whose one-line summary Claude sees from the start — with the
│      name, 80%; needs a paid plan
├── ⏸ the "ask once: YouTube, LinkedIn or both" rule in the `source` input's
│      description, since `instructions` doesn't arrive
└── ⏸ test it with three kinds of question: ones that name the saves, ones that
       only describe the need, and ones where it should stay quiet
```

The percentages are one developer's, for a news connector over 298 chats.
