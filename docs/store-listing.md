# Chrome Web Store listing

The text to paste into the Chrome Web Store Developer Dashboard, field by field.

## Store listing

**Name:** SaveAndRead

**Summary** (up to 132 characters):
Search everything you save on YouTube and LinkedIn, all in one place.

**Category:** Tools

**Description:**

Search everything you save on YouTube and LinkedIn, all in one place.

SaveAndRead is a browser extension that brings your YouTube playlists and LinkedIn saved posts together and helps you find the right one when you need it.

Search by meaning
Type a topic or a question and see the saves that match what you mean, even when they use different words. In LinkedIn posts, the sentence that best answers your search is highlighted.

Bring your saves together
Choose the YouTube playlists you want and import your saved posts from LinkedIn. Every video and post becomes part of the same search.

Stay up to date
Turn on the daily check and new videos in your chosen playlists are added automatically.

Ask Claude about your saves
Connect SaveAndRead to Claude and ask what you've saved on any topic. The videos and posts appear right in your conversation, ready to open.
Setup guide: https://github.com/codereyinish/SaveAndRead#-use-it-in-claude

Keep your saves private
Your saves are stored and searched on your computer, with no account and no tracking. Connecting Claude is optional: you sign in with Google, and only the saves that match your question pass through our server to Claude. We never store them.

SaveAndRead is not affiliated with YouTube, LinkedIn or Anthropic.

**Screenshots** (1280×800), in this order: search across both sources; search by meaning, with a highlighted answer; the three steps to import; saves shown in Claude. The saves in them are made up.

## Privacy practices

**Single purpose:** Import the videos and posts you saved on YouTube and LinkedIn, and search them by meaning, in the extension or from an AI app you connect.

**Permission justifications:**
- *storage* — keeps your imported saves and settings on your computer.
- *alarms* — if you turn on the daily check (off by default), adds videos newly saved to the YouTube playlists you chose, once a day. If you turn on AI apps (also off by default), reconnects to the server when the connection drops.
- *offscreen* — runs the search model in a hidden page to prepare new saves for search right after they are imported.
- *identity* — if you turn on AI apps (off by default), opens the Google sign-in that connects your browser to the AI app you use.
- *Content scripts on youtube.com and linkedin.com* — read your own playlists and your own Saved posts page when you import them.

**Remote code:** No. All code, including the model's engine, ships inside the extension. The models' weights are downloaded once as data.

**Data usage:** Collects *website content* (the titles, links and text of what you saved), kept on your device. Only if you turn on AI apps: *personally identifiable information* (email address and Google account ID) and *authentication information* (the sign-in's access tokens), and the saves that match a search are sent through SaveAndRead's server to the AI app you connected. Not sold, not transferred to anyone else, not used for anything but your search, not used for creditworthiness or lending.

**Privacy policy URL:** https://github.com/codereyinish/SaveAndRead/blob/main/docs/privacy.md
