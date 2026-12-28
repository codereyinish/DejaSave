// Runs inside the chat, in the frame an AI app gives us. It draws the saves
// that show_saves returned: a row of videos, then a row of LinkedIn posts.
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps/app-with-deps";

const app = new App({ name: "SaveAndRead cards", version: "1.0.0" });

app.ontoolresult = ({ structuredContent, isError }) => {
  if (!isError) draw(structuredContent?.saves ?? []);
};
app.onhostcontextchanged = useAppLook;

// Each post loads when its card comes on screen, not all eight at once.
const embeds = new WeakMap();
const nearby = new IntersectionObserver((entries) => {
  for (const { target: card, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    nearby.unobserve(card);
    embedPost(card, embeds.get(card));
  }
});

let framesBlocked = false;
document.addEventListener("securitypolicyviolation", ({ effectiveDirective }) => {
  if (effectiveDirective !== "frame-src") return;
  framesBlocked = true;
  for (const card of document.querySelectorAll(".embedded")) card.classList.remove("embedded");
});

await app.connect();
useAppLook(app.getHostContext());

// Follow the AI app's colours and font, in light and dark.
function useAppLook(context) {
  if (context?.theme) applyDocumentTheme(context.theme);
  if (context?.styles?.variables) applyHostStyleVariables(context.styles.variables);
  if (context?.styles?.css?.fonts) applyHostFonts(context.styles.css.fonts);
}

function draw(saves) {
  const videos = saves.filter((save) => save.source === "youtube").map(videoCard);
  const posts = saves.filter((save) => save.source === "linkedin").map(postCard);
  const sections = [];
  if (videos.length) {
    const row = element("div", "videos");
    row.append(...videos);
    sections.push(section("Videos", videos.length, row));
  }
  if (posts.length) {
    const row = element("div", "posts");
    row.append(...posts);
    sections.push(section("LinkedIn", posts.length, row));
  }
  document.getElementById("cards").replaceChildren(...sections);
}

function section(name, count, ...content) {
  const heading = element("h2", "", `${name} `);
  heading.append(element("span", "", count));
  const box = element("section");
  box.append(heading, ...content);
  return box;
}

function videoCard(save) {
  const card = link("video", save.link);
  const image = element("img");
  image.alt = "";
  image.src = `https://i.ytimg.com/vi/${encodeURIComponent(save.videoId)}/mqdefault.jpg`;
  card.append(image, element("div", "title", save.title), element("div", "sub", save.channel));
  return card;
}

// A post is LinkedIn's own embedded post. Our card, with the text we saved, is
// there until it has loaded, and stays if the AI app blocks other sites. A
// saved link has no post to embed.
function postCard(save) {
  const card = element("article", "post");
  const isPost = save.type === "post";
  const names = element("div");
  names.append(
    element("div", "title", isPost ? save.author : save.title),
    element("div", "sub", isPost ? dayOf(save.published) : save.site),
  );
  const head = element("header");
  if (isPost) head.append(element("span", `initials ${colourOf(save.author)}`, initialsOf(save.author)));
  head.append(names);
  const saved = element("div", "saved");
  saved.append(head);
  const foot = element("footer");
  foot.append(link("open", save.link, isPost ? "Open on LinkedIn ↗" : "Open ↗"));
  card.append(saved, foot);
  if (isPost) {
    saved.append(element("p", "text", save.text));
    // For a post that is gone from LinkedIn: its error page looks like any
    // other page from here, so you choose.
    const toggle = element("button", "", "Show saved text");
    toggle.addEventListener("click", () => {
      const showsSaved = card.classList.toggle("shows-saved");
      toggle.textContent = showsSaved ? "Show LinkedIn post" : "Show saved text";
    });
    foot.prepend(toggle);
    nearby.observe(card);
    embeds.set(card, save.link.replace("/feed/update/", "/embed/feed/update/"));
  }
  return card;
}

function embedPost(card, url) {
  const frame = element("iframe", "embed");
  frame.title = "LinkedIn post";
  frame.src = url;
  frame.addEventListener("load", () => !framesBlocked && card.classList.add("embedded"));
  card.prepend(frame);
}

// The same author always gets the same colour. The four are in page.html.
function colourOf(name) {
  const sum = [...name].reduce((total, letter) => total + letter.codePointAt(0), 0);
  return ["blue", "green", "gold", "brick"][sum % 4];
}

// "Armand Ruiz" as "AR". We don't save the author's photo.
function initialsOf(name) {
  const words = name.match(/\p{L}+/gu) ?? [];
  return [words[0], words.length > 1 && words.at(-1)].filter(Boolean).map((word) => [...word][0].toUpperCase()).join("");
}

// The frame can't open pages itself; the AI app does it, after asking.
function link(className, url, text) {
  const a = element("a", className, text);
  a.href = url;
  a.addEventListener("click", (event) => {
    event.preventDefault();
    app.openLink({ url });
  });
  return a;
}

// Text is always set as text, never as HTML: titles and posts were written by others.
function element(tag, className = "", text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// "2024-05-17" as "17 May 2024". Read as local midnight, so the day
// doesn't shift with the time zone.
function dayOf(date) {
  return new Date(`${date}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
