/**
 * Preload for recordbase-web in the app window. Exposes `window.recordbaseDesktop`
 * (see recordbase-web `lib/desktop-shell.ts`), tags <html> so the client styles
 * the window chrome (`desktop-shell`, `platform-<os>`, `desktop-vibrancy`,
 * `desktop-full-screen`), and tells main which theme the client uses so the
 * window's vibrancy matches.
 */
import { contextBridge, ipcRenderer } from "electron";
import {
  IPC,
  SIGN_IN,
  type DesktopCommand,
  type SignInBeginResult,
  type SignInOpenResult,
  type ThemeSource,
} from "@shared/ipc-contract";

const MAX_URL = 4000;

/**
 * Preloads run before the document has an <html> element. Run `fn` once it
 * exists, which is still before the page's own scripts and first paint.
 */
function withRoot(fn: (root: HTMLElement) => void) {
  if (document.documentElement) return fn(document.documentElement);
  const observer = new MutationObserver(() => {
    if (!document.documentElement) return;
    observer.disconnect();
    fn(document.documentElement);
  });
  observer.observe(document, { childList: true });
}

withRoot((root) => {
  root.classList.add("desktop-shell", `platform-${process.platform}`);
  if (process.platform === "darwin") root.classList.add("desktop-vibrancy");
});

ipcRenderer.on(IPC.fullScreen, (_event, fullScreen: boolean) => {
  withRoot((root) => root.classList.toggle("desktop-full-screen", fullScreen === true));
});

/* --- tab commands from the app menu --------------------------------------- */

const listeners = new Set<(command: DesktopCommand) => void>();

ipcRenderer.on(IPC.command, (_event, command: DesktopCommand) => {
  if (listeners.size === 0) {
    // No workspace open (sign-in, workspace list): ⌘W closes the window.
    if (command.type === "close-tab") ipcRenderer.send(IPC.closeWindow);
    // No tabs to open it in (onboarding, sign-in): load the page here. Main
    // only sends client paths (target=_blank links, `recordbase://` links).
    if (command.type === "open-url" && command.path.startsWith("/") && !command.path.startsWith("//")) {
      window.location.assign(command.path);
    }
    return;
  }
  for (const listener of listeners) listener(command);
});

/* --- theme → native appearance -------------------------------------------- */

// recordbase-web keeps its setting in localStorage (next-themes) and toggles
// `dark` / `light` on <html>. Follow the setting, not the class, so "system"
// keeps tracking the OS.
function themeSource(): ThemeSource {
  try {
    const stored = localStorage.getItem("recordbase-theme");
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // ignore
  }
  return "system";
}
let lastTheme: ThemeSource | null = null;
function reportTheme() {
  const next = themeSource();
  if (next === lastTheme) return;
  lastTheme = next;
  ipcRenderer.send(IPC.themeSource, next);
}
withRoot((root) => {
  new MutationObserver(reportTheme).observe(root, { attributes: true, attributeFilter: ["class"] });
  reportTheme();
});

/* --- bridge ----------------------------------------------------------------- */

contextBridge.exposeInMainWorld("recordbaseDesktop", {
  version: 3,
  platform: process.platform,
  /** Menu / keyboard tab commands. Returns an unsubscribe function. */
  onCommand: (listener: unknown) => {
    if (typeof listener !== "function") return () => {};
    const fn = listener as (command: DesktopCommand) => void;
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  closeWindow: () => ipcRenderer.send(IPC.closeWindow),
  /** Sign in through the system browser (recordbase-auth → loopback → this window). */
  signIn: {
    begin: () => ipcRenderer.invoke(SIGN_IN.begin) as Promise<SignInBeginResult>,
    open: (url: unknown) =>
      ipcRenderer.invoke(SIGN_IN.open, typeof url === "string" ? url.slice(0, MAX_URL) : "") as Promise<SignInOpenResult>,
    wait: () => ipcRenderer.invoke(SIGN_IN.wait) as Promise<SignInOpenResult>,
    cancel: () => ipcRenderer.invoke(SIGN_IN.cancel) as Promise<void>,
  },
});
