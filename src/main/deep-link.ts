/**
 * `recordbase://` links: the system browser hands back to the app, e.g. after a
 * Polar checkout (recordbase-web `/billing/checkout-return?desktop=1`).
 *
 *   recordbase://open?path=/onboarding/workspace/plans?workspace_id=…
 *
 * brings the window to the front and opens `path` in the client. macOS delivers
 * links through `open-url`; Windows and Linux pass them on the command line.
 */
import path from "node:path";
import { app, BrowserWindow } from "electron";
import { deepLinkPath, DEEP_LINK_SCHEME } from "@shared/urls";
import { clientUrl } from "./config";
import { sendCommand } from "./menu";
import { createWindow } from "./window";

/** A link that arrived before the app was ready. */
let pending: string | null = null;
let ready = false;

function handle(url: string) {
  const target = deepLinkPath(url, clientUrl());
  if (target === null) return;
  if (!ready) {
    pending = url;
    return;
  }

  const [win] = BrowserWindow.getAllWindows();
  if (!win) {
    createWindow(target);
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  app.focus({ steal: true });
  sendCommand({ type: "open-url", path: target }, win);
}

function fromArgv(argv: string[]): string | undefined {
  return argv.find((arg) => arg.startsWith(`${DEEP_LINK_SCHEME}://`));
}

/** Call before `app.whenReady()`: macOS can deliver the launch link early. */
export function registerDeepLinks() {
  if (process.defaultApp) {
    // `pnpm dev` runs the stock Electron binary with the app path as an argument.
    if (process.argv[1]) {
      app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.execPath, [path.resolve(process.argv[1])]);
    }
  } else {
    app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME);
  }

  app.on("open-url", (event, url) => {
    event.preventDefault();
    handle(url);
  });

  const launchLink = fromArgv(process.argv);
  if (launchLink) pending = launchLink;
}

/** A second launch (Windows / Linux deliver links this way). Returns whether it carried a link. */
export function handleSecondInstance(argv: string[]): boolean {
  const link = fromArgv(argv);
  if (!link) return false;
  handle(link);
  return true;
}

/**
 * Call once the app is ready. Returns the client path a launch link asked for,
 * so the first window opens there instead of the client's start page.
 */
export function takeLaunchPath(): string | null {
  ready = true;
  const url = pending;
  pending = null;
  return url ? deepLinkPath(url, clientUrl()) : null;
}
