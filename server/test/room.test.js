import { env } from "cloudflare:workers";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { expect, it, vi } from "vitest";

const roomOf = (user) => env.ROOM.get(env.ROOM.idFromName(user));

// Stands in for the real extension: joins a room and answers with `reply`.
async function joinAsExtension(room, reply) {
  const response = await room.fetch("https://room/", { headers: { Upgrade: "websocket" } });
  const socket = response.webSocket;
  socket.accept();
  socket.addEventListener("message", ({ data }) => {
    if (data !== "pong") reply?.(JSON.parse(data), socket);
  });
  return socket;
}

const answerWithTitle = ({ id, query }, socket) =>
  socket.send(JSON.stringify({ id, saves: [{ title: `About ${query}` }] }));

it("returns the extension's saves", async () => {
  const room = roomOf("answers");
  await joinAsExtension(room, answerWithTitle);
  expect(await room.search("RAG")).toEqual({ saves: [{ title: "About RAG" }] });
});

it("says not_connected when no extension is there", async () => {
  expect(await roomOf("empty").search("RAG")).toEqual({ problem: "not_connected" });
});

it("matches answers that come back in a different order", async () => {
  const room = roomOf("order");
  const questions = [];
  await joinAsExtension(room, (question, socket) => {
    questions.push(question);
    if (questions.length === 2) questions.reverse().forEach((q) => answerWithTitle(q, socket));
  });
  const [ai, fitness] = await Promise.all([room.search("AI"), room.search("fitness")]);
  expect(ai.saves[0].title).toBe("About AI");
  expect(fitness.saves[0].title).toBe("About fitness");
});

it("keeps users apart", async () => {
  await joinAsExtension(roomOf("user-a"), answerWithTitle);
  expect(await roomOf("user-b").search("RAG")).toEqual({ problem: "not_connected" });
});

it("stops waiting when the extension leaves mid-search", async () => {
  const room = roomOf("leaves");
  await joinAsExtension(room, (question, socket) => socket.close(1000, "bye"));
  expect(await room.search("RAG")).toEqual({ problem: "not_connected" });
});

it("passes on the reason when the extension's search fails", async () => {
  const room = roomOf("fails");
  await joinAsExtension(room, ({ id }, socket) =>
    socket.send(JSON.stringify({ id, error: "model not loaded" })));
  expect(await room.search("RAG")).toEqual({ problem: "search_failed", reason: "model not loaded" });
});

it("gives up after 30 seconds without an answer", async () => {
  const room = roomOf("silent");
  await joinAsExtension(room);
  await runInDurableObject(room, async (instance) => {
    vi.useFakeTimers();
    try {
      let result;
      instance.search("RAG").then((value) => { result = value; });
      await vi.advanceTimersByTimeAsync(29_999);
      expect(result).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(result).toEqual({ problem: "no_answer" });
    } finally {
      vi.useRealTimers();
    }
  });
});

it("still reaches the extension after the room has slept", async () => {
  const room = roomOf("sleeps");
  await joinAsExtension(room, answerWithTitle);
  await evictDurableObject(room);
  expect(await room.search("RAG")).toEqual({ saves: [{ title: "About RAG" }] });
});

it("answers ping with pong", async () => {
  const socket = await joinAsExtension(roomOf("ping"));
  const pong = new Promise((resolve) => socket.addEventListener("message", ({ data }) => resolve(data)));
  socket.send("ping");
  expect(await pong).toBe("pong");
});

it("asks for the details of picked saves", async () => {
  const room = roomOf("shows");
  await joinAsExtension(room, ({ id, show }, socket) => socket.send(JSON.stringify({ id, saves: show.map((key) => ({ id: key })) })));
  expect(await room.show(["youtube:a", "linkedin:b"])).toEqual({ saves: [{ id: "youtube:a" }, { id: "linkedin:b" }] });
});

it("passes on where to search", async () => {
  const room = roomOf("source");
  await joinAsExtension(room, ({ id, source }, socket) => socket.send(JSON.stringify({ id, saves: [{ source }] })));
  expect(await room.search("RAG", "linkedin")).toEqual({ saves: [{ source: "linkedin" }] });
});

it("passes on which page to send, and whether more is left", async () => {
  const room = roomOf("pages");
  await joinAsExtension(room, ({ id, page }, socket) => socket.send(JSON.stringify({ id, saves: [{ page }], more: page < 3 })));
  expect(await room.search("RAG", "all", 2)).toEqual({ saves: [{ page: 2 }], more: true });
  expect(await room.search("RAG", "all", 3)).toEqual({ saves: [{ page: 3 }], more: false });
});
