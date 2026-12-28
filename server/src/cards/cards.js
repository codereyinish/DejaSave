// Runs inside the chat, in the frame an AI app gives us. It draws the saves
// that show_saves returned: videos in a row, LinkedIn posts below.
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps/app-with-deps";

// How much of a post shows before "see more", as on the extension's search page.
const PREVIEW = 250;

const app = new App({ name: "SaveAndRead cards", version: "1.0.0" });

app.ontoolresult = ({ structuredContent, isError }) => {
  if (!isError) draw(structuredContent?.saves ?? []);
};
app.onhostcontextchanged = useAppLook;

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
  if (posts.length) sections.push(section("LinkedIn", posts.length, ...posts));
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

// A post opens and closes in place; a saved link has no text to open.
function postCard(save) {
  const card = element("article", "post");
  const isPost = save.type === "post";
  card.append(
    element("div", "title", isPost ? save.author : save.title),
    element("div", "sub", isPost ? `LinkedIn post · ${dayOf(save.published)}` : `LinkedIn link · ${save.site}`),
  );
  const open = link("open", save.link, isPost ? "Open on LinkedIn ↗" : "Open ↗");
  if (!isPost) {
    card.append(open);
    return card;
  }

  const text = element("p", "text");
  const cut = save.text.length > PREVIEW;
  // Cut at the last space before PREVIEW, so no word is split.
  const end = save.text.lastIndexOf(" ", PREVIEW);
  const opening = save.text.slice(0, end > 0 ? end : PREVIEW).trimEnd();
  const toggle = element("button");
  let isOpen = !cut;
  const show = () => {
    text.replaceChildren(isOpen ? save.text : `${opening}… `);
    toggle.textContent = isOpen ? "see less" : "see more";
    toggle.setAttribute("aria-expanded", isOpen);
    if (cut) isOpen ? text.after(toggle) : text.append(toggle);
    open.hidden = !isOpen;
  };
  toggle.addEventListener("click", () => {
    isOpen = !isOpen;
    show();
    toggle.focus();
  });
  card.append(text, open);
  show();
  return card;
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
