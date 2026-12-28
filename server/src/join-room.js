import { ANSWER_SCOPE } from "./extension-client.js";

const PROTOCOL = "saveandread";
const TOKEN_PREFIX = "token.";

// /extension: the extension opens its live connection here. Browsers can't
// send an Authorization header with a WebSocket, so the token arrives in the
// list of protocols. It is checked before anything opens; then the connection
// goes to the room named after the person's Google ID.
export async function joinRoom(request, env) {
  if (request.headers.get("Upgrade") !== "websocket") {
    return new Response("Expected a WebSocket", { status: 426 });
  }
  const protocols = (request.headers.get("Sec-WebSocket-Protocol") ?? "").split(",").map((p) => p.trim());
  const token = decode(protocols.find((p) => p.startsWith(TOKEN_PREFIX))?.slice(TOKEN_PREFIX.length));
  const person = token && (await env.OAUTH_PROVIDER.unwrapToken(token));
  if (!person) return new Response("Unknown or expired token", { status: 401 });
  if (!person.scope.includes(ANSWER_SCOPE)) return new Response("This token can't answer searches", { status: 403 });

  const room = env.ROOM.get(env.ROOM.idFromName(person.userId));
  const joined = await room.fetch(request.url, { headers: { Upgrade: "websocket" } });
  // Name the protocol we chose; the token is never sent back.
  return new Response(null, {
    status: 101,
    webSocket: joined.webSocket,
    headers: { "Sec-WebSocket-Protocol": PROTOCOL },
  });
}

function decode(base64url) {
  try {
    return atob(base64url.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return undefined; // missing or not base64
  }
}
