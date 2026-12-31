import { app } from "electron";

const DEV_CLIENT_URL = "http://localhost:3100";
const PROD_CLIENT_URL = "https://app.recordbase.ai";

/** Hosts a development build may load the client from over plain HTTP. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Whether an overridden client URL may be used. The client gets the desktop
 * bridge, so a packaged build only loads it over HTTPS; a development build may
 * also use a dev server on this machine.
 */
function isAllowedClientUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol === "https:") return true;
  return !app.isPackaged && url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
}

function pickClientUrl(): string {
  const overrides: [name: string, value: string | undefined][] = [
    ["RECORDBASE_CLIENT_URL", process.env.RECORDBASE_CLIENT_URL],
    ["MAIN_VITE_RECORDBASE_CLIENT_URL", import.meta.env.MAIN_VITE_RECORDBASE_CLIENT_URL],
  ];
  for (const [name, raw] of overrides) {
    const value = raw?.trim();
    if (!value) continue;
    if (isAllowedClientUrl(value)) return value;
    console.warn(
      `Ignoring ${name}=${JSON.stringify(value)}: the client URL must use https` +
        (app.isPackaged ? "." : " (or http on localhost in a development build)."),
    );
  }
  return app.isPackaged ? PROD_CLIENT_URL : DEV_CLIENT_URL;
}

let resolved: string | undefined;

/**
 * recordbase-web origin. `RECORDBASE_CLIENT_URL` at runtime overrides the
 * build-time value; an override that isn't allowed (see `isAllowedClientUrl`) is
 * ignored with a warning.
 */
export function clientUrl(): string {
  resolved ??= pickClientUrl();
  return resolved;
}

/** Persistent session for the client so sign-in survives restarts. */
export const CLIENT_PARTITION = "persist:recordbase";
