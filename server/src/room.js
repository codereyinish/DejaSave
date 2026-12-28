import { DurableObject } from "cloudflare:workers";

const ANSWER_TIMEOUT_MS = 30_000;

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

  // Sends the extension a question. Returns { saves }, with { more } for a search,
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

  // The extension answers: { id, saves, more }, or { id, error } if its search
  // failed. `more` says whether another page is left.
  async webSocketMessage(extension, message) {
    const { id, saves, more, error } = JSON.parse(message);
    this.finish(id, error ? { problem: "search_failed", reason: error } : { saves, more });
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

  // Two computers can be connected at once; the latest one is asked.
  newestConnection() {
    return this.ctx.getWebSockets()
      .filter((socket) => socket.readyState === WebSocket.OPEN)
      .sort((a, b) => b.deserializeAttachment().connectedAt - a.deserializeAttachment().connectedAt)[0];
  }
}
