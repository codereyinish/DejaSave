// Gets this extension's key card from the DejaSave server, so AI apps you
// connect can search your saves. Loaded by background.js.

const SERVER = "https://saveandread-connector.saveandread.workers.dev";
const CLIENT_ID = `${SERVER}/extension.json`;
// Renew a card this long before it runs out.
const RENEW_EARLY_MS = 60 * 1000;

const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomText = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

// What Chrome says when you close the sign-in window.
const WINDOW_CLOSED = "The user did not approve access.";
// What it says when a sign-in window from an earlier click is still open.
const WINDOW_OPEN = "Only one web auth flow is allowed at a time.";

// Opens the sign-in window, and stores the card that comes back. Pressing
// Deny or closing the window is your choice, not an error: nothing changes.
async function signIn() {
  const redirectUri = chrome.identity.getRedirectURL();
  const state = randomText();
  // The server gets only the secret's fingerprint now, and the secret itself
  // when the code is swapped, so a stolen code is useless (PKCE).
  const secret = randomText();
  const fingerprint = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));

  const url = new URL(`${SERVER}/authorize`);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: redirectUri,
    state,
    code_challenge: base64url(new Uint8Array(fingerprint)),
    code_challenge_method: "S256",
  });
  const replyUrl = await chrome.identity.launchWebAuthFlow({ url: url.href, interactive: true })
    .catch((error) => {
      if (error.message === WINDOW_OPEN) throw new Error("a sign-in window is already open. Finish it or close it, then try again.");
      if (error.message !== WINDOW_CLOSED) throw error;
    });
  if (!replyUrl) return;
  const reply = new URL(replyUrl).searchParams;
  if (reply.get("state") !== state) throw new Error("The sign-in reply didn't match. Please try again.");
  if (reply.get("error") === "access_denied") return;
  if (reply.get("error")) throw new Error(reply.get("error"));

  await requestCard({
    grant_type: "authorization_code",
    code: reply.get("code"),
    redirect_uri: redirectUri,
    code_verifier: secret,
  });
}

// Forgets the card here, and cancels it on the server so it stops working.
async function signOut() {
  const { card } = await chrome.storage.local.get("card");
  await chrome.storage.local.remove(["card", "connectError"]);
  if (!card) return;
  await fetch(`${SERVER}/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({ client_id: CLIENT_ID, token: card.refreshToken }),
  }).catch(() => {}); // offline: the card is gone from here and lapses by itself
}

// The card to show the server, renewed if it is about to run out. Undefined
// when you haven't connected, or not used it for 30 days.
let renewing = null; // one renewal at a time; a second call waits for the first
async function getCard() {
  const { card } = await chrome.storage.local.get("card");
  if (!card || card.expiresAt - RENEW_EARLY_MS > Date.now()) return card?.accessToken;
  renewing ??= requestCard({ grant_type: "refresh_token", refresh_token: card.refreshToken })
    .finally(() => (renewing = null));
  return renewing;
}

async function requestCard(fields) {
  const response = await fetch(`${SERVER}/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({ client_id: CLIENT_ID, ...fields }),
  });
  const body = await response.json();
  if (!response.ok) {
    // The server no longer knows this card: show the Connect button again.
    if (body.error === "invalid_grant") await chrome.storage.local.remove("card");
    throw new Error(body.error_description || `HTTP ${response.status}`);
  }
  await chrome.storage.local.set({
    card: {
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
      expiresAt: Date.now() + body.expires_in * 1000,
    },
  });
  return body.access_token;
}
