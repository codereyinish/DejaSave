// The Allow page shown at /authorize, in the extension's own look:
// system font, a dark page, its green #A3E635 for the main action, its grey
// borders and 6px corners for the rest, and its bookmark-with-eyes icon.

const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="30" fill="#1D2119"/><path d="M44 23h40a10 10 0 0 1 10 10v71L64 83l-30 21V33a10 10 0 0 1 10-10z" fill="#A3E635"/><circle cx="60" cy="50" r="7.5" fill="#1D2119"/><circle cx="81" cy="50" r="7.5" fill="#1D2119"/></svg>`;

const CHECK = `<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#2B3A16"/><path d="M6 10.5l2.5 2.5L14 7.5" fill="none" stroke="#A3E635" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const CROSS = `<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#3A2423"/><path d="M7 7l6 6M13 7l-6 6" fill="none" stroke="#FF9B93" stroke-width="2" stroke-linecap="round"/></svg>`;

const INFO = `<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="none" stroke="#A3E635" stroke-width="1.8"/><path d="M10 9v5" stroke="#A3E635" stroke-width="1.8" stroke-linecap="round"/><circle cx="10" cy="6.2" r="1.1" fill="#A3E635"/></svg>`;

const escape = (value) => String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// The extension is ours, so its page only says what turning this on does.
const FOR_EXTENSION = `<h1>Let your AI apps search your saves</h1>
  <p class="source">They can search while Chrome is open. They can't change or delete anything.</p>`;

export function consentPage(details, handle, isExtension) {
  const name = escape(details.clientName);
  const requestedBy = details.clientDomain
    ? `Requested by <strong>${escape(details.clientDomain)}</strong>`
    : `Requested by ${name}, whose name is not verified`;
  const loopback = details.redirectIsLoopback
    ? `<p class="warning"><strong>This sends access to an app on your computer.</strong> Continue only if you just started connecting from it.</p>`
    : "";
  const forApp = `<h1>${name} wants to search your saves</h1>
  <p class="source">${requestedBy} · Access goes to <strong>${escape(details.redirectHost)}</strong></p>
  <h2>${name} will be able to</h2>
  <ul class="can">
    <li>${CHECK}Search the YouTube videos and LinkedIn posts you saved</li>
  </ul>
  <h2>${name} won't be able to</h2>
  <ul class="cannot">
    <li>${CROSS}Change or delete your saves</li>
    <li>${CROSS}See your Google password</li>
  </ul>`;
  const account = isExtension
    ? "Use the same Google account when you connect an AI app."
    : "Use the same Google account as in the SaveAndRead extension.";
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect ${name} to SaveAndRead</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(ICON)}">
<style>
  :root { color-scheme: dark; --accent: #A3E635; --accent-hover: #B8F05E; --on-accent: #121510;
    --bg: #121510; --raised: #1D2119; --hover: #282D22; --line: #363D2E; --text: #EEF1F2; --muted: #A5AD9C;
    --ok: #A3E635; --danger: #FF9B93; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    background: var(--bg); font: 14px system-ui, sans-serif; color: var(--text); }
  main { width: 100%; max-width: 400px; margin: 24px 16px; padding: 28px; box-sizing: border-box;
    background: var(--raised); border: 1px solid var(--line); border-radius: 12px; }
  .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 24px; font-size: 15px; font-weight: 600; }
  .brand svg { width: 32px; height: 32px; }
  h1 { font-size: 18px; margin: 0 0 6px; }
  .source { margin: 0 0 20px; color: var(--muted); font-size: 13px; }
  h2 { font-size: 13px; margin: 16px 0 6px; color: var(--muted); }
  ul { list-style: none; margin: 0; padding: 0; color: var(--text); line-height: 1.5; }
  li { display: flex; gap: 10px; align-items: flex-start; padding: 4px 0; }
  li svg { width: 20px; height: 20px; flex: none; }
  .note { display: flex; gap: 10px; align-items: flex-start; margin: 20px 0 0; padding: 10px 12px;
    background: var(--bg); border: 1px solid var(--line); border-radius: 6px; color: var(--muted); line-height: 1.5; }
  .note svg { width: 20px; height: 20px; flex: none; }
  .note strong { color: var(--text); }
  .warning { margin: 16px 0 0; padding: 10px 12px; background: #3A2423; border-radius: 6px; color: var(--danger); line-height: 1.5; }
  .row { display: flex; gap: 8px; margin-top: 20px; }
  button { flex: 1; padding: 9px; font: inherit; cursor: pointer; border: 1px solid var(--line); border-radius: 6px; background: var(--raised); color: var(--text); }
  button:hover { background: var(--hover); }
  .primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .primary:hover { background: var(--accent-hover); }
</style>
<main>
  <div class="brand">${ICON}SaveAndRead</div>
  ${isExtension ? FOR_EXTENSION : forApp}
  ${loopback}
  <div class="note">${INFO}<span>Next you'll sign in with Google. <strong>${account}</strong></span></div>
  <form method="post">
    <input type="hidden" name="handle" value="${escape(handle)}">
    <div class="row">
      <button name="decision" value="deny">Deny</button>
      <button name="decision" value="allow" class="primary">Allow</button>
    </div>
  </form>
</main>
</html>`;
}
