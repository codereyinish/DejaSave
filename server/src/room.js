import { DurableObject } from "cloudflare:workers";

const ANSWER_TIMEOUT_MS = 30_000;
// The extension says "still here" every 20 seconds. After two missed ones its
// connection is dead, as when the computer sleeps, even if it never closed.
const SILENT_MS = 50_000;

// One room per user, named after their Google ID. The user's extension stays
// connected here, and search_saves asks its questions here. Saves only pass
// through; nothing is stored.
export class Room extends DurableObject {
  // Questions sent to the extension and not answered yet: number -> question.
  waiting = new Map();

  constructor(ctx, env) {
    super(ctx, env);
    // Answers the extension's "still here" message without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  // The extension arrives. Cloudflare holds its connection, so the room can
  // sleep between searches.
  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected a WebSocket", { status: 426 });
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ connectedAt: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }

  // search_saves asks for the saves closest to a query. `source` is "youtube",
  // "linkedin" or "all"; `page` is which part of the results to send.
  search(query, source, page) {
    return this.ask({ query, source, page });
  }

  // show_saves asks for the full details of the saves an AI app picked.
  show(ids) {
    return this.ask({ show: ids });
  }

  // Sends the extension a question. Returns { saves }, with { more, tip } for a search,
  // or { problem }.
  async ask(question) {
    const extension = this.newestConnection();
    if (!extension) return { problem: "not_connected" };

    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.finish(id, { problem: "no_answer" }), ANSWER_TIMEOUT_MS);
      this.waiting.set(id, { resolve, timer, extension });
      extension.send(JSON.stringify({ id, ...question }));
    });
  }

  // The extension answers: { id, saves, more, tip }, or { id, error } if its search
  // failed, with notReady when there is nothing to search yet. `more` says whether another page is left;
  // `tip` is there when some playlists aren't imported.
  async webSocketMessage(extension, message) {
    const { id, saves, more, tip, error, notReady } = JSON.parse(message);
    this.finish(id, error ? { problem: notReady ? "not_ready" : "search_failed", reason: error } : { saves, more, tip });
  }

  // The extension left: stop waiting for answers that can't come.
  async webSocketClose(extension) {
    extension.close();
    for (const [id, question] of this.waiting) {
      if (question.extension === extension) this.finish(id, { problem: "not_connected" });
    }
  }

  // Gives the result to the search that is waiting for it.
  finish(id, result) {
    const question = this.waiting.get(id);
    if (!question) return;
    clearTimeout(question.timer);
    this.waiting.delete(id);
    question.resolve(result);
  }

  // Two computers can be connected at once; the latest one still there is asked.
  newestConnection() {
    return this.ctx.getWebSockets()
      .filter((socket) => socket.readyState === WebSocket.OPEN && this.stillThere(socket))
      .sort((a, b) => b.deserializeAttachment().connectedAt - a.deserializeAttachment().connectedAt)[0];
  }

  stillThere(socket) {
    const lastPing = this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0;
    return Date.now() - Math.max(lastPing, socket.deserializeAttachment().connectedAt) < SILENT_MS;
  }
}
