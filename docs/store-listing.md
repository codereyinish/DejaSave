# Chrome Web Store listing

The text to paste into the Chrome Web Store Developer Dashboard, field by field.

## Store listing

**Name:** SaveAndRead

**Summary** (up to 132 characters):
Search everything you save on YouTube and LinkedIn, all in one place.

**Category:** Tools

**Description:**

You come across a great article or video while scrolling. You don't have time for it now, but you know it will be useful later, so you save it. Then, when you finally need to research that topic, you start from zero and forget about the list you picked yourself.

SaveAndRead turns that list into something you can search. It brings your saved YouTube videos and LinkedIn posts into one place, so what you saved is there when you need it.

Import your saves
Choose the YouTube playlists you want and bring in your saved posts from LinkedIn. More platforms are coming.

Search your own way
Type a topic, a question or whatever you remember. SaveAndRead looks for the meaning, so you don't need the exact title or words. In LinkedIn posts, it can also highlight the sentence that best answers your search.

Search inside AI apps
Connect SaveAndRead to Claude and ask what you've saved on any topic. The videos and posts appear in your chat, ready to open.
Setup guide: https://github.com/codereyinish/SaveAndRead#-use-it-in-claude

Your saves stay private
Your saves are stored and searched on your computer, with no account and no tracking. Connecting an AI app is optional. If you do, you sign in with Google, and only the saves that match your question pass through our server to that app. We never store them.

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
