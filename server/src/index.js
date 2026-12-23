import { OAuthProvider, AuthorizationError } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";

const ORIGIN = "https://saveandread-connector.saveandread.workers.dev";

// /mcp: the door Claude knocks on with its key card. The library has already
// checked the card; ctx.props is what /callback stored for this person.
const mcpHandler = {
  fetch(request, env, ctx) {
    const { email } = ctx.props;
    return createMcpHandler(() => {
      const server = new McpServer({ name: "SaveAndRead", version: "0.1.0" });
      // Temporary: proves sign-in works end to end. Replaced by search_saves.
      server.registerTool(
        "whoami",
        { description: "Says which Google account this connector is signed in with." },
        () => ({ content: [{ type: "text", text: `You're signed in as ${email}.` }] }),
      );
      return server;
    })(request, env, ctx);
  },
};

// Everything that isn't /mcp: the "Allow Claude?" page and Google's return.
const pagesHandler = {
  async fetch(request, env) {
    const oauth = env.OAUTH_PROVIDER;
    const url = new URL(request.url);
    try {
      // 1. Claude's popup arrives: ask "Allow Claude to search your saves?"
      if (url.pathname === "/authorize" && request.method === "GET") {
        const authRequest = await oauth.parseAuthRequest(request);
        const details = await oauth.describeConsent(authRequest);
        const consent = await oauth.beginConsent(authRequest);
        consent.headers.set("Content-Type", "text/html; charset=utf-8");
        return new Response(consentPage(details, consent.handle), { headers: consent.headers });
      }

      // 2. Allow or Deny was clicked. On Allow, send the person to Google.
      if (url.pathname === "/authorize" && request.method === "POST") {
        const form = await request.formData();
        const handle = String(form.get("handle"));
        if (form.get("decision") !== "allow") {
          const denied = await oauth.denyConsent(request, handle);
          return new Response(null, { status: 302, headers: denied.headers });
        }
        const approved = await oauth.approveConsent(request, handle);
        const verifier = crypto.randomUUID() + crypto.randomUUID();
        const { state, headers } = await oauth.beginUpstream(approved.request, {
          data: { verifier },
          headers: approved.headers,
        });
        const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
        google.search = new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          redirect_uri: `${url.origin}/callback`,
          response_type: "code",
          scope: "openid email",
          state,
          code_challenge: await s256(verifier),
          code_challenge_method: "S256",
          prompt: "select_account",
        });
        headers.set("Location", google.href);
        return new Response(null, { status: 302, headers });
      }

      // 3. Google sends the person back: learn their email, then return to Claude.
      if (url.pathname === "/callback") {
        const { request: original, data, headers } = await oauth.finishUpstream(request);
        if (url.searchParams.get("error")) {
          headers.set("Location", authorizationErrorRedirect(original));
          return new Response(null, { status: 302, headers });
        }
        const person = await googleUser(env, url, data.verifier);
        const { redirectTo } = await oauth.completeAuthorization({
          request: original,
          userId: person.sub,
          metadata: {},
          scope: original.scope,
          props: { sub: person.sub, email: person.email },
        });
        headers.set("Location", redirectTo);
        return new Response(null, { status: 302, headers });
      }

      return new Response("Hello from SaveAndRead");
    } catch (error) {
      if (error instanceof AuthorizationError && error.redirectTo) {
        return Response.redirect(error.redirectTo, 302);
      }
      if (error instanceof AuthorizationError) {
        return new Response(error.description, { status: 400 });
      }
      throw error;
    }
  },
};

// Trades Google's one-time code for the person's verified Google ID and email.
async function googleUser(env, url, verifier) {
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      code: url.searchParams.get("code"),
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/callback`,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  if (!tokenResponse.ok) throw new Error(`Google token exchange failed: ${tokenResponse.status}`);
  const { access_token } = await tokenResponse.json();
  const userResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  if (!userResponse.ok) throw new Error(`Google userinfo failed: ${userResponse.status}`);
  const user = await userResponse.json();
  if (!user.email_verified) throw new Error("Google account email is not verified");
  return { sub: user.sub, email: user.email };
}

function authorizationErrorRedirect(original) {
  const back = new URL(original.redirectUri);
  back.searchParams.set("error", "access_denied");
  if (original.state) back.searchParams.set("state", original.state);
  back.searchParams.set("iss", ORIGIN);
  return back.href;
}

async function s256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const escape = (value) => String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// The "Allow Claude?" page, in the extension's own look: system font, the
// popup's blue for the main action, its grey borders for the rest.
function consentPage(details, handle) {
  const name = escape(details.clientName);
  const origin = details.clientDomain
    ? `Published by <strong>${escape(details.clientDomain)}</strong>.`
    : "This app registered itself; its name is not verified.";
  const loopback = details.redirectIsLoopback
    ? "<p><strong>This sends access to an app on your computer.</strong> Continue only if you just started connecting from it.</p>"
    : "";
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect ${name} to SaveAndRead</title>
<style>
  :root { --accent: #2E5AAC; }
  body { margin: 0; padding: 48px 16px; font: 14px system-ui, sans-serif; color: #1a1a1a; }
  main { max-width: 360px; margin: 0 auto; }
  h1 { font-size: 15px; margin: 0 0 12px; }
  p { color: #444; line-height: 1.5; }
  .row { display: flex; gap: 8px; margin-top: 16px; }
  button { flex: 1; padding: 8px; font: inherit; cursor: pointer; border: 1px solid #d4d4d8; border-radius: 6px; background: #fff; color: #1a1a1a; }
  button:hover { background: #f4f4f5; }
  .primary { background: var(--accent); border-color: var(--accent); color: #fff; }
  .primary:hover { background: #244A8F; }
</style>
<main>
  <h1>Allow ${name} to search your SaveAndRead saves?</h1>
  <p>${origin} Access will be sent to <strong>${escape(details.redirectHost)}</strong>.</p>
  ${loopback}
  <p>Next you'll sign in with Google. Use the same Google account as in the SaveAndRead extension.</p>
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

export default new OAuthProvider({
  apiRoute: "/mcp",
  apiHandler: mcpHandler,
  defaultHandler: pagesHandler,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/oauth/token",
  scopesSupported: ["saves:read"],
  requiredScopes: ["saves:read"],
  resourceMetadata: {
    resource: `${ORIGIN}/mcp`,
    authorization_servers: [ORIGIN],
  },
  clientIdMetadataDocumentEnabled: true,
  // 30 days that restart each time Claude renews its card.
  refreshTokenIdleTTL: 30 * 24 * 60 * 60,
});
