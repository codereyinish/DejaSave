// How the server knows the SaveAndRead extension when it asks for a card.
// Like an AI app, it is named by a URL holding a description of itself; the
// server serves that description at /extension.json.

export const READ_SCOPE = "saves:read"; // an AI app's card: may ask for saves
export const ANSWER_SCOPE = "saves:answer"; // the extension's card: may answer

// Chrome hands these addresses only to the extension with that ID.
const REDIRECT_URIS = [
  "https://mgpnlckhaekclpbkeecdjfpgoneepndd.chromiumapp.org/", // Chrome Web Store
  "https://iidknpcjolnfpncjlhcpjfbhlodhccjl.chromiumapp.org/", // the copy loaded from this repo
];

export const extensionClientId = (origin) => `${origin}/extension.json`;

export const extensionClient = (origin) => ({
  client_id: extensionClientId(origin),
  client_name: "SaveAndRead extension",
  redirect_uris: REDIRECT_URIS,
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
});

// What a card may do depends on who asks, not on what they ask for, so an AI
// app can never get a card that answers as the extension.
export const scopeFor = (clientId, origin) =>
  [clientId === extensionClientId(origin) ? ANSWER_SCOPE : READ_SCOPE];
