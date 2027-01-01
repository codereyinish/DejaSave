import { OAuthProvider, AuthorizationError, insufficientScope } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { consentPage } from "./consent-page.js";
import { ANSWER_SCOPE, READ_SCOPE, extensionClient, extensionClientId, scopeFor } from "./extension-client.js";
import { z } from "zod";
import { joinRoom } from "./join-room.js";
import { CARDS, registerCards } from "./cards/index.js";
import {registerAppTool} from "@modelcontextprotocol/ext-apps/server"

// Cloudflare finds the room class through this file.
export { Room } from "./room.js";

// What Claude tells the user when no extension is connected: only the steps.
const notConnected = (email) =>
  `DejaSave isn't connected. Don't open or offer to open YouTube or LinkedIn in a browser instead. Reply with only these steps, nothing else:
1. Open Chrome on the computer where you use DejaSave.
2. Click the DejaSave icon and check that "Connect AI apps" is on, with ${email}.
3. Ask me again in a minute.`;

const ORIGIN = "https://saveandread-connector.saveandread.workers.dev";

// /mcp: the door Claude knocks on with its key card. The library has already
// checked the card; ctx.props is what /callback stored for this person.
const mcpHandler = {
  fetch(request, env, ctx){
    // The extension's card can't be used to search, only to answer.
    if (!ctx.auth.scope.includes(READ_SCOPE)) return insufficientScope(ctx.auth, [READ_SCOPE]);
    const {sub, email} = ctx.props //get google id and email from previosuly signed in from KV notebook
    return createMcpHandler( ()=> {
      const server = new McpServer(
        {
          name: "DejaSave", version: "0.1.0"
        },
        {
          instructions:
           "DejaSave holds the videos and posts this user chose to save, so it is often a " +
            "better source than the open web for what they personally found useful. When the " +
            "user asks to learn or understand a topic, answer first, then offer in one line to check " +
            "what they saved about it, once per chat. When the user wants videos, posts or links on a topic, or isn't happy with the ones found, " +
            "offer to check their saves. Once they've used it, keep using it for related " +
            "questions unless they say otherwise. Before the first search in a chat, if the user " +
            "hasn't said where to look, ask once: YouTube, LinkedIn or both. Keep using that answer " +
            "until they ask for something else. If a search can't run or finds nothing, don't offer to " +
            "look through YouTube or LinkedIn in a browser instead; do that only if the user asks for it.",
          // Tells AI apps that some tools here come with a page (MCP Apps).
          capabilities: { extensions: { "io.modelcontextprotocol/ui": {} } },
        },
      );

      server.registerTool(
        // 1st .name
        "search_saves",
        {
          //2nd. details(an object)
          description:
           "Search the user's saved YouTube videos and LinkedIn posts by meaning. " +
            "Use it when the user asks about something they saved, watched or bookmarked, or one " +
            "of their playlists, even if they don't say \"saved\". " +
            "Page 1 returns up to 20 YouTube and 10 LinkedIn matches, best first, each with its title, " +
            "link and a short excerpt; the best match may not be first, so read them all. " +
            "Later pages return fewer. `more` says whether another page is left. " +
            "Use one search per topic: a broad question can need a few, but don't search the same " +
            "topic again in other words. Get another page only when the user asks for more. " +
            "An empty list means nothing matched.",

        //the form claude fills in
        inputSchema: z.object({
          query: z.string().describe("One topic in 3 to 6 words, keeping any detail the user gave, like \"free quantization resources\". Leave out \"how to\" and don't write a full question."),
          source: z.enum(["youtube", "linkedin", "all"]).describe("Where to search: the user's choice, or all."),
          page: z.number().int().min(1).max(3).default(1).describe("Which part of the results to get. 1 is the best matches. When the user wants more, ask for the next page with the same query and source.")
        })
        },

        //3rd. the function that runs when Claude calls the tool
        async (input) => {
          const room = env.ROOM.get(env.ROOM.idFromName(sub)); //find the person's room
          const answer = await room.search(input.query, input.source,input.page) //send the query and where to look, wait for the extension
          if (answer.problem === "not_connected") {
            return {
              isError: true,
              content: [
                { type: "text", text: notConnected(email) },
              ]
            };
          }
          if (answer.problem === "not_ready") {
            return {
              isError: true,
              content: [
                { type: "text", text: answer.reason },
              ]
            };
          }
          if (answer.problem) {
            return {
              isError: true,
              content: [
                { type: "text", text: `The search didn't finish: ${answer.reason ?? "the extension took too long to answer"}. Try once more. This doesn't mean they have nothing saved.` },
              ]
            };
          }
          return {
            content: [
              { type: "text", text: JSON.stringify({saves: answer.saves, more: answer.more, tip: answer.tip}) },
            ]
          }
        }
      );

      registerAppTool(
        server,
        "show_saves",
        {
          description:
          "Show saves to the user as cards , with thumbnails and full posts. " +
          "Use it after search_saves, with the ids of the ones that best answer the user",
          inputSchema: z.object({
            ids: z.array(z.string()).min(1).max(8).describe("The ids from search_saves, best first. "),
          }),
          _meta: {ui: {resourceUri: CARDS}}
          
        },
        //ask the extesnion for teh cards...
        async(input) => {
          const room = env.ROOM.get(env.ROOM.idFromName(sub)); //find the user's room where the extesnion is present
          const answer = await room.show(input.ids); //ask the extension for these saves and wait for the result
          if (answer.problem === "not_connected") {
            return {
              isError: true,
              content: [
                { type: "text", text: notConnected(email) },
              ],
            };
          }
          if (answer.problem) {
            return {
              isError: true,
              content: [
                { type: "text", text: `The cards couldn't be loaded: ${answer.reason ?? "the extension took too long to answer"}. Try once more.` },
              ],
            };
          }
          return{
            content: [
              {type: "text", text: `Showed ${answer.saves.length} saves as cards. Don't list them again`},
            ],
            structuredContent: {saves: answer.saves},
          };
        }
      )
      registerCards(server); // the page that draws saves as cards //show_saves brings the information from the extension ,registerCard brings the Card(the web page format)


      //3. Hand the server back, then answer the request
      return server;
    })(request, env,ctx); //we passed the request, env, ctx that we got from "fetch request" inside the  new server instance

  }
}

// Everything that isn't /mcp: the Allow page and Google's return.
const pagesHandler = {
  async fetch(request, env) {
    const oauth = env.OAUTH_PROVIDER;
    const url = new URL(request.url);
    try {
      if (url.pathname === "/extension.json") return Response.json(extensionClient(ORIGIN));
      if (url.pathname === "/extension") return joinRoom(request, env);

      // 1. An AI app's or the extension's window arrives: ask "Allow?"
      if (url.pathname === "/authorize" && request.method === "GET") {
        const authRequest = await oauth.parseAuthRequest(request);
        authRequest.scope = scopeFor(authRequest.clientId, ORIGIN);
        const details = await oauth.describeConsent(authRequest);
        const consent = await oauth.beginConsent(authRequest);
        consent.headers.set("Content-Type", "text/html; charset=utf-8");
        return new Response(consentPage(details, consent.handle, authRequest.clientId === extensionClientId(ORIGIN)), { headers: consent.headers });
      }

      // 2. Allow or Deny was clicked. On Allow, send the person to Google.
      if (url.pathname === "/authorize" && request.method === "POST") {
        const form = await request.formData();
        const handle = String(form.get("handle"));
        if (form.get("decision") !== "allow") {
          const denied = await oauth.denyConsent(request, handle);
          return new Response(null, { status: 302, headers: denied.headers });
        }
        const approved = await oauth.approveConsent(request, handle);
        const verifier = crypto.randomUUID() + crypto.randomUUID();
        const { state, headers } = await oauth.beginUpstream(approved.request, {
          data: { verifier },
          headers: approved.headers,
        });
        const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
        google.search = new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          redirect_uri: `${url.origin}/callback`,
          response_type: "code",
          scope: "openid email",
          state,
          code_challenge: await s256(verifier),
          code_challenge_method: "S256",
          prompt: "select_account",
        });
        headers.set("Location", google.href);
        return new Response(null, { status: 302, headers });
      }

      // 3. Google sends the person back: learn their email, then return to the app.
      if (url.pathname === "/callback") {
        const { request: original, data, headers } = await oauth.finishUpstream(request);
        if (url.searchParams.get("error")) {
          headers.set("Location", authorizationErrorRedirect(original));
          return new Response(null, { status: 302, headers });
        }
        const person = await googleUser(env, url, data.verifier);
        const { redirectTo } = await oauth.completeAuthorization({
          request: original,
          userId: person.sub,
          metadata: {},
          scope: original.scope,
          props: { sub: person.sub, email: person.email },
        });
        headers.set("Location", redirectTo);
        return new Response(null, { status: 302, headers });
      }

      return new Response("Hello from DejaSave");
    } catch (error) {
      if (error instanceof AuthorizationError && error.redirectTo) {
        return Response.redirect(error.redirectTo, 302);
      }
      if (error instanceof AuthorizationError) {
        return new Response(error.description, { status: 400 });
      }
      throw error;
    }
  },
};

// Trades Google's one-time code for the person's verified Google ID and email.
async function googleUser(env, url, verifier) {
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      code: url.searchParams.get("code"),
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/callback`,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  if (!tokenResponse.ok) throw new Error(`Google token exchange failed: ${tokenResponse.status}`);
  const { access_token } = await tokenResponse.json();
  const userResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  if (!userResponse.ok) throw new Error(`Google userinfo failed: ${userResponse.status}`);
  const user = await userResponse.json();
  if (!user.email_verified) throw new Error("Google account email is not verified");
  return { sub: user.sub, email: user.email };
}

function authorizationErrorRedirect(original) {
  const back = new URL(original.redirectUri);
  back.searchParams.set("error", "access_denied");
  if (original.state) back.searchParams.set("state", original.state);
  back.searchParams.set("iss", ORIGIN);
  return back.href;
}

async function s256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export default new OAuthProvider({
  apiRoute: "/mcp",
  apiHandler: mcpHandler,
  defaultHandler: pagesHandler,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/oauth/token",
  scopesSupported: [READ_SCOPE, ANSWER_SCOPE],
  requiredScopes: [READ_SCOPE],
  resourceMetadata: {
    resource: `${ORIGIN}/mcp`,
    authorization_servers: [ORIGIN],
  },
  clientIdMetadataDocumentEnabled: true,
  // 30 days that restart each time the app renews its card.
  refreshTokenIdleTTL: 30 * 24 * 60 * 60,
});
