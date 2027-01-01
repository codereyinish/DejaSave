# DejaSave privacy policy

DejaSave lets you search the videos you saved on YouTube and the posts you saved on LinkedIn by what they mean. Importing and searching happen in your own browser, without an account, and there are no analytics. Your saves leave your browser only if you turn on *Connect AI apps*, which is off by default; see [If you turn on AI apps](#if-you-turn-on-ai-apps).

## What it reads

- **Your YouTube playlists**, from youtube.com, when you click *Load my playlists*, *Import* or *Refresh* in the extension, and, only if you turn on *Check ticked playlists daily*, once a day for the playlists you ticked, to add videos saved since: each video's title, channel, link and thumbnail address.
- **Your LinkedIn saved posts**, from your LinkedIn *Saved posts* page, only after you click *Import saved posts* on that page: each post's author, text, date and link, and the title and website of saved links.

It reads only those pages, and only when you start an import or have turned on the daily check.

## Where it keeps it

Your saves, and the numbers the search model computes from them, are stored in your browser's own storage for the extension (`chrome.storage.local` and IndexedDB). They stay there unless you turn on *Connect AI apps*. Removing the extension deletes them.

## What it connects to, and why

- **YouTube Data API** (`www.googleapis.com`), after you import YouTube saves: to fetch each saved video's description, publish date and length. The request carries the video ids and an API key, nothing else.
- **Hugging Face** (`huggingface.co`), once for each model: to download the open search model (`multilingual-e5-small`) and, the first time an AI app searches, a second one that orders the results (`ms-marco-MiniLM-L-6-v2`). Your browser then keeps them, and all searching runs on your computer. No saves or searches are sent.
- **YouTube thumbnails** (`i.ytimg.com`): to show the picture of each video in your search results, as YouTube itself does.

- **DejaSave's server and Google sign-in**, only if you turn on *Connect AI apps*, as described next.

## If you turn on AI apps

This lets an AI app you choose, such as Claude, search your saves while Chrome is open. It is off until you switch it on in the popup.

- **Sign-in.** You sign in with Google, once in the extension and once in the AI app. DejaSave's server, which runs on Cloudflare, receives your Google account ID and email address. It uses them to connect the AI app to your own browser and nobody else's, and to tell you which account to use. It keeps them with your sign-in, which lapses after 30 days without use.
- **Searches.** When the AI app searches, its search goes through the server to your browser, and the matching saves go back the same way: titles, links and excerpts, how many playlists or posts you have imported, and the full text of the posts it shows you as cards. The server passes them on and does not store them. The AI app then handles them under its own privacy policy.
- **Cards.** Cards shown inside the AI app load thumbnails from YouTube and posts from LinkedIn, so those sites can see the request, as on any page that embeds them.
- **Turning it off.** The same switch disconnects your browser and cancels its access. You can also remove DejaSave in the AI app's settings.

DejaSave does not sell your data, does not share it with anyone but the AI apps you connect, and does not use it for anything but your own search.

## Questions

Open an issue at https://github.com/codereyinish/DejaSave/issues.
