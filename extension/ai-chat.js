// "Connect AI chat" on the search page. Signs you in as the popup's switch
// does, then opens Claude with this connector filled in for you to confirm.
// Kept out of search.js, which waits for your saves and the model.

const button = document.getElementById("ai");
const panel = document.getElementById("ai-panel");
const claude = document.getElementById("claude");
const note = document.getElementById("claude-note");
const copy = document.getElementById("copy");
const address = document.getElementById("address").textContent;

const CLAUDE_URL = `https://claude.ai/customize/connectors?${new URLSearchParams({
  modal: "add-custom-connector",
  connectorName: "DejaSave",
  connectorUrl: address,
})}`;

function open(opened) {
  panel.hidden = !opened;
  button.setAttribute("aria-expanded", opened);
}
button.addEventListener("click", () => open(panel.hidden));
document.addEventListener("click", (e) => {
  if (!e.target.closest(".head")) open(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") open(false);
});

const signedIn = async () => Boolean((await chrome.storage.local.get("card")).card);

claude.addEventListener("click", async () => {
  if (!(await signedIn())) {
    claude.disabled = true;
    note.textContent = "Signing in with Google…";
    await chrome.runtime.sendMessage({ type: "connect" });
    claude.disabled = false;
  }
  if (await signedIn()) {
    note.textContent = "In Claude, choose Continue, then Add, then Connect.";
    chrome.tabs.create({ url: CLAUDE_URL });
    return;
  }
  const { connectError } = await chrome.storage.local.get("connectError");
  note.textContent = connectError ? `Couldn't connect: ${connectError}` : "Sign-in was cancelled.";
});

copy.addEventListener("click", async () => {
  await navigator.clipboard.writeText(address);
  copy.textContent = "Copied ✓";
  setTimeout(() => (copy.textContent = "Copy"), 1500);
});
