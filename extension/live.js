// Keeps this extension connected to your room on the SaveAndRead server, so
// AI apps can ask it to search while Chrome is open. Loaded by background.js.

// Chrome stops this script after 30 seconds without events, which would close
// the connection. A message every 20 seconds prevents that.
const PING_MS = 20 * 1000;
// After a drop, try again after 1 second, then 2, 4, 8 and 16, so a server in
// trouble isn't flooded. Then the alarm tries once a minute; it also wakes
// this script if Chrome stopped it.
const RETRY_MS = [1000, 2000, 4000, 8000, 16000];
const RECONNECT_ALARM = "reconnect";

let socket = null;
let joining = false;
let retries = 0;
let retryTimer;

async function joinRoom() {
  if (socket || joining) return;
  clearTimeout(retryTimer);
  joining = true;
  try {
    const { card } = await chrome.storage.local.get("card");
    if (!card) return; // not signed in
    if (!(await chrome.alarms.get(RECONNECT_ALARM))) {
      await chrome.alarms.create(RECONNECT_ALARM, { periodInMinutes: 1 });
    }
    openSocket(await getCard());
  } catch {
    retryLater(); // the card couldn't be renewed, most likely offline
  } finally {
    joining = false;
  }
}

function openSocket(token) {
  // Browsers can't set an Authorization header here, so the token goes in the
  // list of protocols. It is encoded because that list doesn't allow ":".
  const encoded = base64url(new TextEncoder().encode(token));
  const opened = new WebSocket(`${SERVER.replace("https", "wss")}/extension`, ["saveandread", `token.${encoded}`]);
  socket = opened;
  let pingTimer;
  let answered = true;

  opened.onopen = () => {
    retries = 0;
    chrome.storage.session.set({ unreachable: false });
    pingTimer = setInterval(() => {
      // No pong since the last ping: the line is dead, as after a sleep.
      if (!answered) return ended();
      answered = false;
      opened.send("ping");
    }, PING_MS);
  };
  opened.onmessage = ({ data }) => {
    if (data === "pong") {
      answered = true;
      return;
    }
    // The room asks to search, { id, query, source, page }, or for the details of
    // saves the AI app picked, { id, show }. The id goes back with the answer, so the
    // room knows which question it belongs to.
    const { id, query, source, page, show } = JSON.parse(data);
    (show ? detailsOf(show).then((saves) => ({ saves })) : answerSearch(query, source, page))
      .then((answer) => ({ id, ...answer }), (error) => ({ id, error: error.message, notReady: error.notReady }))
      .then((reply) => opened.readyState === WebSocket.OPEN && opened.send(JSON.stringify(reply)));
  };
  opened.onclose = ended;

  function ended() {
    clearInterval(pingTimer);
    opened.onclose = null;
    opened.close();
    if (socket !== opened) return; // you signed out
    socket = null;
    retryLater();
  }
}

function retryLater() {
  if (retries === RETRY_MS.length) {
    chrome.storage.session.set({ unreachable: true });
    return; // the alarm takes over
  }
  // Up to half as long again, at random, so that after an outage everyone's
  // extension doesn't come back at the same moment.
  const wait = RETRY_MS[retries] * (1 + Math.random() / 2);
  retries += 1;
  retryTimer = setTimeout(joinRoom, wait);
}

function leaveRoom() {
  clearTimeout(retryTimer);
  retries = 0;
  chrome.alarms.clear(RECONNECT_ALARM);
  chrome.storage.session.set({ unreachable: false });
  const leaving = socket;
  socket = null;
  leaving?.close();
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === RECONNECT_ALARM) joinRoom();
});
chrome.runtime.onStartup.addListener(joinRoom); // Chrome opened
joinRoom(); // this script started: installed, reloaded, or woken by Chrome
