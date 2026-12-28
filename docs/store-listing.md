# Chrome Web Store listing

The text to paste into the Chrome Web Store Developer Dashboard, field by field.

## Store listing

**Name:** SaveAndRead

**Summary** (up to 132 characters):
Search semantically on anything you save on the internet. Works with YouTube and LinkedIn today.

**Category:** Tools

**Description:**

Search semantically on anything you save on the internet. Works with YouTube and LinkedIn today.

You save videos and posts to come back to later, then can't find them when you need them. Type "how to prepare for an AI engineer interview" and SaveAndRead can find the interview story you saved last month, even if it never uses those words.

How it works:
1. Import YouTube: tick the playlists you want and click Import selected.
2. Import LinkedIn: open your Saved posts page, click Import saved posts and scroll through your posts.
3. Search: results come in two tabs, LinkedIn and YouTube, best match first.

Use it in Claude (optional):
1. In the SaveAndRead popup, turn on Connect AI apps and sign in with Google.
2. In Claude's settings, open Connectors, add a custom connector and paste https://saveandread-connector.saveandread.workers.dev/mcp
3. Sign in with the same Google account.
4. Keep Chrome open and ask: "What did I save about system design?"

Private by design:
Search runs on your computer, with no account and no tracking. The first search downloads the search model once (about 118 MB).

Connect AI apps is off by default. If you turn it on, you sign in with Google, and the saves that match an AI app's search pass through SaveAndRead's server to that app. The server doesn't store them.

After a YouTube import, video IDs are sent to YouTube to fetch each video's description, for better results. No key is needed.

SaveAndRead is not affiliated with YouTube or LinkedIn.

**Screenshots** (1280×800): the search page with LinkedIn results and a highlighted answer; the popup; the YouTube tab.

## Privacy practices

**Single purpose:** Import the videos and posts you saved on YouTube and LinkedIn, and search them by meaning, in the extension or from an AI app you connect.

**Permission justifications:**
- *storage* — keeps your imported saves and settings on your computer.
- *alarms* — if you turn on the daily check (off by default), adds videos newly saved to the YouTube playlists you chose, once a day.
- *offscreen* — runs the search model in a hidden page to prepare new saves for search right after they are imported.
- *identity* — if you turn on AI apps (off by default), opens the Google sign-in that connects your browser to the AI app you use.
- *Content scripts on youtube.com and linkedin.com* — read your own playlists and your own Saved posts page when you import them.

**Remote code:** No. All code, including the model's engine, ships inside the extension. The models' weights are downloaded once as data.

**Data usage:** Collects *website content* (the titles, links and text of what you saved), kept on your device. Only if you turn on AI apps: *personally identifiable information* (email address and Google account ID) and *authentication information* (the sign-in's access tokens), and the saves that match a search are sent through SaveAndRead's server to the AI app you connected. Not sold, not transferred to anyone else, not used for anything but your search, not used for creditworthiness or lending.

**Privacy policy URL:** https://github.com/codereyinish/SaveAndRead/blob/main/docs/privacy.md
