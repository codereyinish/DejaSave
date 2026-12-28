import { env } from "cloudflare:workers";
import { createExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import worker from "../src/index.js";

const ORIGIN = "https://saveandread-connector.saveandread.workers.dev";
const EXTENSION = `${ORIGIN}/extension.json`;
const EXTENSION_REDIRECT = "https://mgpnlckhaekclpbkeecdjfpgoneepndd.chromiumapp.org/";
const APP = "https://ai-app.example/client.json";
const APP_REDIRECT = "https://ai-app.example/callback";
const SECRET = "s".repeat(43);

const visit = (url, init) =>
  worker.fetch(new Request(new URL(url, ORIGIN), { redirect: "manual", ...init }), env, createExecutionContext());

// Google and the AI app's website, played by the test. The extension's
// description comes from the real server.
beforeEach(() => {
  env.GOOGLE_CLIENT_SECRET = "test";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const { href } = new URL(input.url ?? input);
    if (href === EXTENSION) return visit(href);
    if (href === APP) {
      return Response.json({ client_id: APP, client_name: "AI app", redirect_uris: [APP_REDIRECT], token_endpoint_auth_method: "none" });
    }
    if (href.startsWith("https://oauth2.googleapis.com/")) return Response.json({ access_token: "google" });
    if (href.startsWith("https://openidconnect.googleapis.com/")) {
      return Response.json({ sub: "1234", email: "me@example.com", email_verified: true });
    }
    throw new Error(`Unexpected request to ${href}`);
  });
});
afterEach(() => vi.restoreAllMocks());

const cookies = (response) => response.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

async function openAllowPage(clientId, redirectUri, extra = {}) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SECRET));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return visit(`/authorize?${new URLSearchParams({
    response_type: "code", client_id: clientId, redirect_uri: redirectUri, state: "abc",
    code_challenge: challenge, code_challenge_method: "S256", ...extra,
  })}`);
}

const swapCode = (clientId, redirectUri, code, secret) =>
  visit("/oauth/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "authorization_code", client_id: clientId, redirect_uri: redirectUri, code, code_verifier: secret }),
  });

// Clicks through the whole sign-in, up to the one-time code.
async function getCode(clientId, redirectUri, extra) {
  const page = await openAllowPage(clientId, redirectUri, extra);
  const handle = (await page.text()).match(/name="handle" value="([^"]+)"/)[1];
  const allowed = await visit("/authorize", {
    method: "POST",
    headers: { Cookie: cookies(page), Origin: ORIGIN },
    body: new URLSearchParams({ handle, decision: "allow" }),
  });
  const google = new URL(allowed.headers.get("Location"));
  expect(google.hostname).toBe("accounts.google.com");
  const back = await visit(`/callback?code=g&state=${encodeURIComponent(google.searchParams.get("state"))}`, {
    headers: { Cookie: cookies(allowed) },
  });
  const reply = new URL(back.headers.get("Location"));
  expect(reply.href.startsWith(redirectUri)).toBe(true);
  expect(reply.searchParams.get("state")).toBe("abc");
  return reply.searchParams.get("code");
}

const callMcp = (card) =>
  visit("/mcp", {
    method: "POST",
    headers: { Host: new URL(ORIGIN).host, Authorization: `Bearer ${card}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });

it("gives the extension a card that can answer but not search", async () => {
  const code = await getCode(EXTENSION, EXTENSION_REDIRECT);
  const card = await (await swapCode(EXTENSION, EXTENSION_REDIRECT, code, SECRET)).json();
  expect(card.scope).toBe("saves:answer");
  expect(card.refresh_token).toBeTruthy();
  expect((await callMcp(card.access_token)).status).toBe(403);
});

it("gives an AI app a card that can search, even if it asks to answer", async () => {
  const code = await getCode(APP, APP_REDIRECT, { scope: "saves:answer" });
  const card = await (await swapCode(APP, APP_REDIRECT, code, SECRET)).json();
  expect(card.scope).toBe("saves:read");
  const tools = await callMcp(card.access_token);
  expect(tools.status).toBe(200);
  expect(await tools.text()).toContain("search_saves");
});

it("refuses a stolen code without the secret", async () => {
  const code = await getCode(EXTENSION, EXTENSION_REDIRECT);
  expect((await swapCode(EXTENSION, EXTENSION_REDIRECT, code, "x".repeat(43))).status).toBe(400);
});

it("refuses to send the reply to another extension", async () => {
  expect((await openAllowPage(EXTENSION, "https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.chromiumapp.org/")).status).toBe(400);
});

it("renews the extension's card", async () => {
  const code = await getCode(EXTENSION, EXTENSION_REDIRECT);
  const card = await (await swapCode(EXTENSION, EXTENSION_REDIRECT, code, SECRET)).json();
  const renewed = await visit("/oauth/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: EXTENSION, refresh_token: card.refresh_token }),
  });
  expect(renewed.status).toBe(200);
  expect((await renewed.json()).scope).toBe("saves:answer");
});

it("cancels the card when the extension disconnects", async () => {
  const code = await getCode(EXTENSION, EXTENSION_REDIRECT);
  const card = await (await swapCode(EXTENSION, EXTENSION_REDIRECT, code, SECRET)).json();
  const post = (fields) =>
    visit("/oauth/token", { method: "POST", body: new URLSearchParams({ client_id: EXTENSION, ...fields }) });
  expect((await callMcp(card.access_token)).status).toBe(403); // known, but can't search
  expect((await post({ token: card.refresh_token })).status).toBe(200);
  expect((await callMcp(card.access_token)).status).toBe(401); // no longer known
  expect((await post({ grant_type: "refresh_token", refresh_token: card.refresh_token })).status).toBe(400);
});

async function getCard(clientId, redirectUri) {
  const code = await getCode(clientId, redirectUri);
  return (await swapCode(clientId, redirectUri, code, SECRET)).json();
}
const encode = (token) => btoa(token).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const join = (protocols) =>
  visit("/extension", { headers: { Upgrade: "websocket", ...(protocols && { "Sec-WebSocket-Protocol": protocols }) } });

it("lets the extension join the room of the person who signed in", async () => {
  const card = await getCard(EXTENSION, EXTENSION_REDIRECT);
  const joined = await join(`saveandread, token.${encode(card.access_token)}`);
  expect(joined.status).toBe(101);
  expect(joined.headers.get("Sec-WebSocket-Protocol")).toBe("saveandread");
  joined.webSocket.accept();
  joined.webSocket.addEventListener("message", ({ data }) => {
    const { id, query } = JSON.parse(data);
    joined.webSocket.send(JSON.stringify({ id, saves: [{ title: `About ${query}` }] }));
  });
  const roomOf = (googleId) => env.ROOM.get(env.ROOM.idFromName(googleId));
  expect(await roomOf("1234").search("RAG")).toEqual({ saves: [{ title: "About RAG" }] });
  expect(await roomOf("9999").search("RAG")).toEqual({ problem: "not_connected" });
});

it("doesn't let an AI app's token join as the extension", async () => {
  const card = await getCard(APP, APP_REDIRECT);
  expect((await join(`saveandread, token.${encode(card.access_token)}`)).status).toBe(403);
});

it("refuses to open a connection without a valid token", async () => {
  expect((await join()).status).toBe(401);
  expect((await join("saveandread, token.%%%")).status).toBe(401);
  expect((await join(`saveandread, token.${encode("1234:made:up")}`)).status).toBe(401);
});
