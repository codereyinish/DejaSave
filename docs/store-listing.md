# Chrome Web Store listing

The text to paste into the Chrome Web Store Developer Dashboard, field by field.

## Store listing

**Name:** DejaSave: Search Saved Posts & Videos for LinkedIn & YouTube™

**Summary** (up to 132 characters):
You've seen it before. Now find it. Search what you saved on LinkedIn and YouTube by meaning, right on your computer.

**Category:** Tools

**Description:**

Most of the time on the internet, you're just doomscrolling. But every now and then you find a really good post or video. You don't get to it right then, but you don't want to skip it either, because you know it will be useful later. So you save it.

Then one day you need to research that exact topic. But your saved list never seems to end, and nobody has the patience to scroll to the bottom of it. So you search the internet all over again, while the good stuff you picked yourself sits there collecting dust.

DejaSave puts that list back to work. Bring in the YouTube videos and LinkedIn posts you saved, search them by meaning, and find the right one the moment you need it.

1. IMPORT YOUR SAVES
Choose the YouTube playlists you want and bring in your saved posts from LinkedIn. More platforms are coming.

2. SEARCH YOUR OWN WAY
Type a topic, a question or whatever you remember. DejaSave looks for the meaning, so you don't need the exact title or words. In LinkedIn posts, it can also highlight the sentence that best answers your search.

3. SEARCH INSIDE AI APPS
Connect DejaSave to Claude and ask what you've saved on any topic. The videos and posts appear in your chat, ready to open.
Setup guide: https://github.com/codereyinish/DejaSave#-use-it-in-claude

YOUR SAVES STAY PRIVATE
Your saves are stored and searched on your computer, with no account and no tracking. Connecting an AI app is optional. If you do, you sign in with Google, and only the saves that match your question pass through our server to that app. We never store them.

DejaSave is not affiliated with YouTube, LinkedIn or Anthropic.

Videos shown in the screenshots are by BraveHub, Ai Guru, Vuk Rosić, Hassan Habib, Academic Lesson, My CS, Smokin' & Grillin with AB, Fitness training with mr.mohsin khan, Sailing Through Wind and Sea and Paws Family's, used under the Creative Commons Attribution licence. They are not affiliated with DejaSave.

**Screenshots** (1280×800), in this order: search across both sources; search by meaning, with a highlighted answer; the three steps to import; Claude suggesting videos from the saves. The LinkedIn posts, the playlists and Claude's answer are made up. The videos are real, published under YouTube's [Creative Commons Attribution licence](https://creativecommons.org/licenses/by/3.0/) (checked on 30 December 2026), with thumbnails resized:

- [The Complete AI Roadmap 2025](https://www.youtube.com/watch?v=yK0o_nh4t-U), BraveHub
- [Neural Networks from Scratch](https://www.youtube.com/watch?v=vJxK8qWDcdA), Ai Guru
- [Become AI Researcher From Scratch](https://www.youtube.com/watch?v=44l-xL7OKLo), Vuk Rosić
- [How LLMs Actually Work](https://www.youtube.com/watch?v=z1y-rofxDKU), Hassan Habib
- [Machine Learning for Beginners](https://www.youtube.com/watch?v=GHCt3rUFXBU), Academic Lesson
- [Python Tutorial - Python for Beginners](https://www.youtube.com/watch?v=P3EKA_7CCFY), My CS
- [Beef Rigatoni Made Easy](https://www.youtube.com/watch?v=uht9kUC3zH0), Smokin' & Grillin with AB
- [Kettlebell lifting, two arms](https://www.youtube.com/watch?v=WlmWj8NNCxo), Fitness training with mr.mohsin khan
- [Philippines Classic Harana Guitar Music](https://www.youtube.com/watch?v=zqPfdwUbKw0), Sailing Through Wind and Sea
- [Funny cat moments](https://www.youtube.com/watch?v=Kd8-yWRLfoI), Paws Family's

**Promo video:** https://www.youtube.com/watch?v=UTm96o7sq-Q ("Meet SaveAndRead: Find What You Saved"). It shows the same videos, credited in its description.

## Privacy practices

**Single purpose:** Import the videos and posts you saved on YouTube and LinkedIn, and search them by meaning, in the extension or from an AI app you connect.

**Permission justifications:**
- *storage* — stores the user's imported saves, playlist choices, settings and optional YouTube API key locally in the browser, so they can be searched later. If the user turns on AI apps, it also keeps that sign-in, so they stay connected.
- *alarms* — if you turn on the daily check (off by default), adds videos newly saved to the YouTube playlists you chose, once a day. If you turn on AI apps (also off by default), reconnects to the server when the connection drops.
- *offscreen* — runs the search model in a hidden page, to prepare new saves for search right after they are imported and, if you turn on AI apps, to answer their searches.
- *identity* — if you turn on AI apps (off by default), opens the Google sign-in that connects your browser to the AI app you use.
- *Content scripts on youtube.com and linkedin.com* — read your own playlists and your own Saved posts page when you import them.

**Remote code:** No. All code, including the model's engine, ships inside the extension. The models' weights are downloaded once as data.

**Data usage:** Collects *website content* (the titles, links and text of what you saved), kept on your device. Only if you turn on AI apps: *personally identifiable information* (email address and Google account ID) and *authentication information* (the sign-in's access tokens), and the saves that match a search are sent through DejaSave's server to the AI app you connected. Not sold, not transferred to anyone else, not used for anything but your search, not used for creditworthiness or lending.

**Privacy policy URL:** https://github.com/codereyinish/DejaSave/blob/main/docs/privacy.md
