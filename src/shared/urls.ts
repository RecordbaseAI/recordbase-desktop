/** URL rules shared by the main process (navigation policy, links) and the preload. */

export function originOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isClientUrl(url: string, clientUrl: string): boolean {
  const origin = originOf(url);
  return origin !== null && origin === originOf(clientUrl);
}

/**
 * Resolve a URL a tab asked to open: relative paths resolve against the client.
 * Returns null for anything that is not a client page.
 */
export function resolveClientUrl(input: string, clientUrl: string): string | null {
  let resolved: string;
  try {
    resolved = new URL(input, clientUrl).toString();
  } catch {
    return null;
  }
  return isClientUrl(resolved, clientUrl) ? resolved : null;
}

export type NavigationDecision = "allow" | "external";

/**
 * Top-level navigation inside the window. Only the client stays in it; every
 * other site opens in the system browser instead. That includes the sign-in
 * site: desktop sign-in runs in the browser (`src/main/sign-in.ts`).
 */
export function navigationDecision(toUrl: string, clientUrl: string): NavigationDecision {
  return isClientUrl(toUrl, clientUrl) ? "allow" : "external";
}

/**
 * Sign-in routes: the client's `/login` and `/auth/…` (where a sign-in hand-off
 * lands) and the server's built-in sign-in site under `/signin`. Only the client
 * goes there by itself, so a sign-in is always one the person started in the app.
 */
function isSignInPath(pathname: string): boolean {
  const segment = pathname.split("/").find((part) => part !== "") ?? "";
  let name = segment;
  try {
    name = decodeURIComponent(segment);
  } catch {
    // Not valid percent-encoding: compare it as written.
  }
  // Routes match without regard to case.
  name = name.toLowerCase();
  return name === "auth" || name === "login" || name.startsWith("signin");
}

/** A client page a link may open: `path` for the client's router, `url` to load it. */
export type ClientLink = { path: string; url: string };

/**
 * The client page a link asks for. A link is a `recordbase://` link, or a
 * target=_blank link / window.open inside the app; `input` is its path or URL.
 * Null when that is not a client page, when it is a sign-in route, and when its
 * path would read as another host if resolved again ("//host/…": the URL parser
 * drops "." and ".." segments, so "/.//host/…" ends up as one).
 */
export function clientLink(input: string, clientUrl: string): ClientLink | null {
  const url = resolveClientUrl(input, clientUrl);
  if (!url) return null;
  const parsed = new URL(url);
  if (parsed.pathname.startsWith("//") || isSignInPath(parsed.pathname)) return null;
  const path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  // The path alone must name the same page.
  return resolveClientUrl(path, clientUrl) === url ? { path, url } : null;
}

/** URL scheme the app registers (recordbase-web links to it after checkout). */
export const DEEP_LINK_SCHEME = "recordbase";

/**
 * The client path a `recordbase://open?path=…` link asks for, or null when the
 * link is malformed or asks for anything but a client page a link may open
 * (see `clientLink`).
 */
export function deepLinkPath(link: string, clientUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(link);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${DEEP_LINK_SCHEME}:` || parsed.hostname !== "open") return null;
  const target = parsed.searchParams.get("path") ?? "/";
  // Only a path on the client: no "//host" and no "scheme:". The URL parser
  // reads "\" as "/", so check it that way.
  const slashed = target.replace(/\\/g, "/");
  if (!slashed.startsWith("/") || slashed.startsWith("//")) return null;
  return clientLink(target, clientUrl)?.path ?? null;
}
