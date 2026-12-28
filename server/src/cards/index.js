import { registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import page from "./built.html";

// The address of the cards page. A tool that names it gets its result drawn as cards.
export const CARDS = "ui://saveandread/cards";

// Lets AI apps fetch the page. Frames may load nothing from outside unless it
// is listed here: the video thumbnails, and LinkedIn's own embedded posts.
export function registerCards(server) {
  registerAppResource(server, "Cards", CARDS, { description: "Shows saves as cards" }, () => ({
    contents: [
      {
        uri: CARDS,
        mimeType: RESOURCE_MIME_TYPE,
        text: page,
        _meta: { ui: { csp: { resourceDomains: ["https://i.ytimg.com"], frameDomains: ["https://www.linkedin.com"] } } },
      },
    ],
  }));
}
