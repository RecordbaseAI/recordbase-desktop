import path from "node:path";
import {
  BrowserWindow,
  clipboard,
  Menu,
  type MenuItemConstructorOptions,
  nativeTheme,
  session,
  shell,
  type WebContents,
} from "electron";
import { IPC } from "@shared/ipc-contract";
import { navigationDecision, originOf, resolveClientUrl } from "@shared/urls";
import { authUrl, clientUrl, CLIENT_PARTITION } from "./config";
import { sendCommand } from "./menu";

const PRELOAD = path.join(import.meta.dirname, "../preload/client.js");

/** Web permissions recordbase-web may use (notifications, clipboard, calls). */
const ALLOWED_PERMISSIONS = new Set([
  "notifications",
  "clipboard-read",
  "clipboard-sanitized-write",
  "media",
  "fullscreen",
]);

/** ERR_ABORTED: a navigation replaced by another one, not a failure. */
const ERR_ABORTED = -3;

function openExternal(url: string) {
  if (originOf(url) !== null || url.startsWith("mailto:") || url.startsWith("tel:")) void shell.openExternal(url);
}

/** Path + search + hash of a client URL, for the client's router. */
function clientPath(url: string): string {
  const parsed = new URL(url);
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Shown when the client can't be reached (offline, or the dev server isn't running). */
function offlinePage(url: string, reason: string): string {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Recordbase</title>
<style>body{font:13px -apple-system,system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#f6f6f8;color:#18181b;-webkit-app-region:drag}
@media (prefers-color-scheme:dark){body{background:#141414;color:#d4d4d4}a{color:#d4d4d4!important;border-color:#333!important}}
main{text-align:center;max-width:380px}h1{font-size:15px;margin:0 0 6px}p{opacity:.65;margin:0 0 16px;word-break:break-all}
a{-webkit-app-region:no-drag;display:inline-block;padding:6px 14px;border:1px solid #ddd;border-radius:999px;color:#18181b;text-decoration:none}</style>
</head><body><main><h1>Can't reach Recordbase</h1><p>${escapeHtml(reason)}<br>${escapeHtml(url)}</p><a href="${escapeHtml(url)}">Try again</a></main></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function attachContextMenu(contents: WebContents) {
  contents.on("context-menu", (_event, params) => {
    const items: MenuItemConstructorOptions[] = [];

    if (params.linkURL && !resolveClientUrl(params.linkURL, clientUrl())) {
      items.push({ label: "Open Link in Browser", click: () => openExternal(params.linkURL) });
    }
    if (params.linkURL) {
      items.push({ label: "Copy Link", click: () => clipboard.writeText(params.linkURL) });
    }

    if (params.isEditable && params.misspelledWord) {
      if (items.length) items.push({ type: "separator" });
      for (const suggestion of params.dictionarySuggestions.slice(0, 5)) {
        items.push({ label: suggestion, click: () => contents.replaceMisspelling(suggestion) });
      }
      items.push({
        label: "Add to Dictionary",
        click: () => contents.session.addWordToSpellCheckerDictionary(params.misspelledWord),
      });
    }

    if (params.isEditable || params.selectionText.trim()) {
      if (items.length) items.push({ type: "separator" });
      const { editFlags } = params;
      if (params.isEditable) items.push({ role: "cut", enabled: editFlags.canCut });
      items.push({ role: "copy", enabled: editFlags.canCopy });
      if (params.isEditable) {
        items.push({ role: "paste", enabled: editFlags.canPaste });
        items.push({ role: "selectAll", enabled: editFlags.canSelectAll });
      }
    }

    if (items.length) Menu.buildFromTemplate(items).popup();
  });
}

/** Where recordbase-web may take this window, and what goes to the browser instead. */
function attachNavigationPolicy(win: BrowserWindow) {
  const contents = win.webContents;

  // target=_blank / window.open: client pages open inside the app (the client
  // routes them into a tab); anything else opens in the default browser.
  contents.setWindowOpenHandler(({ url }) => {
    const resolved = resolveClientUrl(url, clientUrl());
    if (resolved) sendCommand({ type: "open-url", path: clientPath(resolved) }, win);
    else openExternal(url);
    return { action: "deny" };
  });

  contents.on("will-navigate", (event) => {
    const decision = navigationDecision(contents.getURL(), event.url, {
      clientUrl: clientUrl(),
      authUrl: authUrl(),
    });
    if (decision === "external") {
      event.preventDefault();
      openExternal(event.url);
    }
  });

  contents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === ERR_ABORTED || validatedURL.startsWith("data:")) return;
    void win.loadURL(offlinePage(validatedURL || clientUrl(), errorDescription || `Error ${errorCode}`));
  });
}

export function installSessionPolicy() {
  const clientSession = session.fromPartition(CLIENT_PARTITION);
  const fromClient = (url: string | undefined) => Boolean(url && resolveClientUrl(url, clientUrl()));
  clientSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
    callback(ALLOWED_PERMISSIONS.has(permission) && fromClient(details.requestingUrl));
  });
  clientSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
    return ALLOWED_PERMISSIONS.has(permission) && fromClient(requestingOrigin);
  });
}

/** `initialPath`: a client path to open first (a `recordbase://` launch link). */
export function createWindow(initialPath?: string | null): BrowserWindow {
  const isMac = process.platform === "darwin";
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: "Recordbase",
    // macOS, like orchestrator-desktop: hidden title bar (the client's tab bar
    // takes its place) over window vibrancy. Elsewhere: a regular frame.
    ...(isMac
      ? {
          titleBarStyle: "hiddenInset" as const,
          trafficLightPosition: { x: 16, y: 13 },
          transparent: true,
          backgroundColor: "#00000000",
          vibrancy: "under-window" as const,
        }
      : { backgroundColor: nativeTheme.shouldUseDarkColors ? "#141414" : "#f6f6f8" }),
    webPreferences: {
      preload: PRELOAD,
      partition: CLIENT_PARTITION,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });

  win.once("ready-to-show", () => win.show());
  // A slow first load shouldn't leave the app looking like it never opened.
  setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) win.show();
  }, 4000);

  const sendFullScreen = () => win.webContents.send(IPC.fullScreen, win.isFullScreen());
  win.on("enter-full-screen", sendFullScreen);
  win.on("leave-full-screen", sendFullScreen);
  win.webContents.on("dom-ready", sendFullScreen);

  // Trackpad swipe (System Settings → "Swipe between pages") and mouse
  // back / forward buttons move through the client's history.
  const history = win.webContents.navigationHistory;
  win.on("swipe", (_event, direction) => {
    if (direction === "left" && history.canGoBack()) history.goBack();
    if (direction === "right" && history.canGoForward()) history.goForward();
  });
  win.on("app-command", (_event, command) => {
    if (command === "browser-backward" && history.canGoBack()) history.goBack();
    if (command === "browser-forward" && history.canGoForward()) history.goForward();
  });

  attachNavigationPolicy(win);
  attachContextMenu(win.webContents);
  void win.loadURL(initialPath ? new URL(initialPath, clientUrl()).toString() : clientUrl());
  return win;
}
