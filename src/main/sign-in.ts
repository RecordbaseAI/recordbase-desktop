/**
 * Signing in through the system browser, like orchestrator-desktop.
 * recordbase-auth (passkeys, Google) can't run reliably inside a <webview>: Google
 * blocks embedded browsers, and passkeys need the real browser.
 *
 *   1. The client calls `recordbaseDesktop.signIn.begin()`. We listen on a random port on
 *      127.0.0.1 and return the redirect `http://127.0.0.1:<port>/callback?s=<state>`.
 *   2. The client builds `{AUTH_URL}/authorize?client_id=recordbase-desktop&redirect_uri=…`
 *      with its own PKCE challenge, and calls `signIn.open(url)`. We open it in the
 *      default browser.
 *   3. The auth site sends the browser back to the loopback address with `?code=…&state=…`.
 *      We hand the code and state to the client, which redeems them (it holds the verifier).
 *
 * recordbase-auth only accepts this exact loopback shape for `recordbase-desktop`.
 * One sign-in runs at a time.
 */
import crypto from "node:crypto";
import { strings } from "./i18n";
import http from "node:http";
import { app, BrowserWindow, shell, type WebContents } from "electron";
import type { SignInBeginResult, SignInOpenResult } from "@shared/ipc-contract";

/** Long enough to confirm an email or reset a password from the inbox. */
const TIMEOUT_MS = 15 * 60 * 1000;

type Outcome = { code: string; state: string } | { error: string; cancelled?: boolean };

type Session = {
  server: http.Server;
  /** The page that started this sign-in; only it may open, wait for, or cancel it. */
  ownerId: number;
  loopbackState: string;
  settled: boolean;
  timer?: NodeJS.Timeout;
  outcome?: Outcome;
  waiters: ((outcome: Outcome) => void)[];
};

/** Set as soon as a sign-in starts, before its listener is up. */
let session: Session | null = null;

/** Pages (by WebContents id) whose closing already cancels their sign-in. */
const watchedOwners = new Set<number>();

function page(title: string, message: string): string {
  return `<!doctype html><html lang="${app.getLocale()}"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font:15px -apple-system,system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#f6f6f8;color:#18181b}
@media (prefers-color-scheme:dark){body{background:#141414;color:#d4d4d4}}main{text-align:center;max-width:360px}h1{font-size:18px}</style>
</head><body><main><h1>${title}</h1><p>${message}</p></main></body></html>`;
}

function focusApp() {
  const [win] = BrowserWindow.getAllWindows();
  if (process.platform === "darwin") app.focus({ steal: true });
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
}

function settle(s: Session, outcome: Outcome) {
  if (s.settled) return;
  s.settled = true;
  clearTimeout(s.timer);
  s.outcome = outcome;
  for (const waiter of s.waiters.splice(0)) waiter(outcome);
  // Let the browser response flush before closing.
  setTimeout(() => s.server.close(), 500);
  if (session === s) session = null;
}

function toResult(outcome: Outcome): SignInOpenResult {
  return "code" in outcome
    ? { ok: true, code: outcome.code, state: outcome.state }
    : { ok: false, error: outcome.error, cancelled: outcome.cancelled };
}

/** What `begin` answers for a sign-in that ended before its listener was up. */
function toBeginResult(outcome: Outcome | undefined): SignInBeginResult {
  const error = outcome && "error" in outcome ? outcome.error : strings().signIn.couldNotStart;
  return { ok: false, error };
}

/** Cancel the running sign-in: the one `ownerId` started, or whichever it is. */
function cancelOwned(ownerId?: number): void {
  if (session && (ownerId === undefined || session.ownerId === ownerId)) {
    settle(session, { error: strings().signIn.cancelled, cancelled: true });
  }
}

export function cancelSignIn(owner?: WebContents): void {
  cancelOwned(owner?.id);
}

/**
 * Closing the window abandons its sign-in. One listener per page, however many
 * times it starts over; it uses the id read while the page was alive.
 */
function cancelWhenDestroyed(owner: WebContents, ownerId: number) {
  if (watchedOwners.has(ownerId)) return;
  watchedOwners.add(ownerId);
  owner.once("destroyed", () => {
    watchedOwners.delete(ownerId);
    cancelOwned(ownerId);
  });
}

export function beginSignIn(owner: WebContents): Promise<SignInBeginResult> {
  const ownerId = owner.id;
  if (session && !session.settled) {
    // The same page starting again (e.g. "Open browser again") restarts its own flow.
    if (session.ownerId === ownerId) cancelOwned(ownerId);
    else return Promise.resolve({ ok: false, busy: true, error: strings().signIn.finishInBrowser });
  }
  const loopbackState = crypto.randomBytes(24).toString("base64url");

  return new Promise<SignInBeginResult>((resolve) => {
    const server = http.createServer((req, res) => {
      let url: URL;
      try {
        url = new URL(req.url ?? "/", "http://127.0.0.1");
      } catch {
        // A request target that isn't a URL, e.g. "//".
        res.writeHead(400).end();
        return;
      }
      if (url.pathname !== "/callback" || req.method !== "GET" || session !== s) {
        res.writeHead(404).end();
        return;
      }
      if (url.searchParams.get("s") !== loopbackState || s.settled) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
        res.end(page(strings().signIn.linkExpiredTitle, strings().signIn.linkExpiredMessage));
        return;
      }
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state") ?? "";
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      if (code) {
        res.end(page(strings().signIn.signedInTitle, strings().signIn.signedInMessage));
        settle(s, { code, state });
      } else {
        res.end(page(strings().signIn.unfinishedTitle, strings().signIn.unfinishedMessage));
        settle(s, {
          error: url.searchParams.get("error_description") || url.searchParams.get("error") || strings().signIn.unfinished,
        });
      }
      focusApp();
    });

    // The sign-in exists from here on, while the listener is still starting:
    // another `begin` in the meantime finds it (and restarts it, or reports
    // busy) instead of starting a second listener next to it.
    const s: Session = { server, ownerId, loopbackState, settled: false, waiters: [] };
    s.timer = setTimeout(() => settle(s, { error: strings().signIn.timedOut }), TIMEOUT_MS);
    session = s;
    cancelWhenDestroyed(owner, ownerId);

    const couldNotStart = () => {
      settle(s, { error: strings().signIn.couldNotStart });
      resolve({ ok: false, error: strings().signIn.couldNotStart });
    };
    server.on("error", couldNotStart);
    server.listen(0, "127.0.0.1", () => {
      // Cancelled or restarted while the listener was starting.
      if (s.settled) {
        server.close();
        return resolve(toBeginResult(s.outcome));
      }
      const address = server.address();
      if (!address || typeof address === "string") return couldNotStart();
      resolve({ ok: true, redirectUri: `http://127.0.0.1:${address.port}/callback?s=${loopbackState}` });
    });
  });
}

/** Sign-in pages must be HTTPS; development builds may use recordbase-auth on localhost. */
function isAllowedSignInUrl(url: URL): boolean {
  if (url.protocol === "https:") return true;
  return !app.isPackaged && url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
}

/** Open the auth page in the default browser and wait for it to come back. */
export function openSignIn(owner: WebContents, rawUrl: string): Promise<SignInOpenResult> {
  const s = session;
  if (!s || s.ownerId !== owner.id) return Promise.resolve({ ok: false, error: strings().signIn.notStarted });
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    cancelSignIn(owner);
    return Promise.resolve({ ok: false, error: strings().signIn.invalidLink });
  }
  if (!isAllowedSignInUrl(url)) {
    cancelSignIn(owner);
    return Promise.resolve({ ok: false, error: strings().signIn.mustUseHttps });
  }
  return new Promise<SignInOpenResult>((resolve) => {
    if (s.outcome) return resolve(toResult(s.outcome));
    s.waiters.push((outcome) => resolve(toResult(outcome)));
    shell.openExternal(url.toString()).catch((error: Error) => settle(s, { error: error.message }));
  });
}

/**
 * Wait for the browser to come back without opening anything: the redirect is
 * baked into a link Supabase emailed (account confirmation, password reset), and
 * the person opens it from their mail client.
 */
export function waitSignIn(owner: WebContents): Promise<SignInOpenResult> {
  const s = session;
  if (!s || s.ownerId !== owner.id) return Promise.resolve({ ok: false, error: strings().signIn.notStarted });
  return new Promise<SignInOpenResult>((resolve) => {
    if (s.outcome) return resolve(toResult(s.outcome));
    s.waiters.push((outcome) => resolve(toResult(outcome)));
  });
}
