import path from "node:path";
import { strings } from "./i18n";
import {
  BrowserWindow,
  clipboard,
  type Event as ElectronEvent,
  Menu,
  type MenuItemConstructorOptions,
  nativeTheme,
  session,
  shell,
  type WebContents,
} from "electron";
import { CLIENT_ORIGIN_ARG, IPC, WINDOW_MATERIAL_ARG } from "@shared/ipc-contract";
import { clientLink, isClientUrl, navigationDecision, originOf, resolveClientUrl } from "@shared/urls";
import { showsClient } from "./client-page";
import { clientUrl, CLIENT_PARTITION } from "./config";
import { sendCommand } from "./menu";
import { hasWindowMaterial, TITLE_BAR_HEIGHT } from "./platform";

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

/**
 * Open the client page a link asks for: a `recordbase://` link, or a
 * target=_blank link / window.open inside the app (`target` is its path or
 * URL). The client opens it in a tab. When the window shows something else (the
 * offline page, or nothing yet), the page loads in the window instead. Nothing
 * happens for a page a link may not open (see `clientLink`).
 */
export function openClientLink(win: BrowserWindow, target: string) {
  const link = clientLink(target, clientUrl());
  if (!link) return;
  if (showsClient(win.webContents)) sendCommand({ type: "open-url", path: link.path }, win);
  else void win.loadURL(link.url);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Shown when the client can't be reached (offline, or the dev server isn't running). */
function offlinePage(url: string, reason: string): string {
  const copy = strings().offline;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Recordbase</title>
<style>body{font:13px -apple-system,system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#f6f6f8;color:#18181b;-webkit-app-region:drag}
@media (prefers-color-scheme:dark){body{background:#141414;color:#d4d4d4}a{color:#d4d4d4!important;border-color:#333!important}}
main{text-align:center;max-width:380px}h1{font-size:15px;margin:0 0 6px}p{opacity:.65;margin:0 0 16px;word-break:break-all}
a{-webkit-app-region:no-drag;display:inline-block;padding:6px 14px;border:1px solid #ddd;border-radius:999px;color:#18181b;text-decoration:none}</style>
</head><body><main><h1>${escapeHtml(copy.title)}</h1><p>${escapeHtml(reason)}<br>${escapeHtml(url)}</p><a href="${escapeHtml(url)}">${escapeHtml(copy.tryAgain)}</a></main></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function attachContextMenu(contents: WebContents) {
  contents.on("context-menu", (_event, params) => {
    const items: MenuItemConstructorOptions[] = [];
    const copy = strings().context;

    if (params.linkURL && !resolveClientUrl(params.linkURL, clientUrl())) {
      items.push({ label: copy.openLinkInBrowser, click: () => openExternal(params.linkURL) });
    }
    if (params.linkURL) {
      items.push({ label: copy.copyLink, click: () => clipboard.writeText(params.linkURL) });
    }

    if (params.isEditable && params.misspelledWord) {
      if (items.length) items.push({ type: "separator" });
      for (const suggestion of params.dictionarySuggestions.slice(0, 5)) {
        items.push({ label: suggestion, click: () => contents.replaceMisspelling(suggestion) });
      }
      items.push({
        label: copy.addToDictionary,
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
  // routes them into a tab), except its sign-in routes, which no link opens;
  // anything else opens in the default browser.
  contents.setWindowOpenHandler(({ url }) => {
    if (resolveClientUrl(url, clientUrl())) openClientLink(win, url);
    else openExternal(url);
    return { action: "deny" };
  });

  // Only the client loads in the window. A link or a redirect to any other site
  // opens in the default browser, and the window stays where it is.
  const keepClientInWindow = (event: ElectronEvent<{ url: string; isMainFrame: boolean }>) => {
    if (!event.isMainFrame) return;
    if (navigationDecision(event.url, clientUrl()) === "external") {
      event.preventDefault();
      openExternal(event.url);
    }
  };
  contents.on("will-navigate", keepClientInWindow);
  contents.on("will-redirect", keepClientInWindow);

  contents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === ERR_ABORTED || validatedURL.startsWith("data:")) return;
    // "Try again" leads back to the client, whatever failed to load.
    const retryUrl = isClientUrl(validatedURL, clientUrl()) ? validatedURL : clientUrl();
    void win.loadURL(offlinePage(retryUrl, errorDescription || `Error ${errorCode}`));
  });
}

export function installSessionPolicy() {
  const clientSession = session.fromPartition(CLIENT_PARTITION);

  // Permissions go to the client's own page: its top frame, not a frame embedded in it.
  const fromClient = (url: string | undefined) => typeof url === "string" && isClientUrl(url, clientUrl());
  clientSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
    callback(ALLOWED_PERMISSIONS.has(permission) && details.isMainFrame === true && fromClient(details.requestingUrl));
  });
  clientSession.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => {
    return ALLOWED_PERMISSIONS.has(permission) && details.isMainFrame === true && fromClient(requestingOrigin);
  });

  // The window's page is only ever requested from the client, whatever starts
  // the load: a link, a redirect, history, or `loadURL`. The navigation events
  // (see `attachNavigationPolicy`) send other sites to the browser before they
  // get here; this stops any load they don't see.
  clientSession.webRequest.onBeforeRequest(
    { urls: ["http://*/*", "https://*/*"], types: ["mainFrame"] },
    (details, callback) => {
      callback({ cancel: navigationDecision(details.url, clientUrl()) !== "allow" });
    },
  );
}

/** Solid window background where there's no system material (matches the client's shell). */
function solidBackground(): string {
  return nativeTheme.shouldUseDarkColors ? "#141414" : "#f6f6f8";
}

/** Windows: the native min / max / close buttons over the right end of the tab bar. */
function titleBarOverlay() {
  return {
    // Transparent, so the tab bar (and Mica) show behind the buttons; Windows
    // still draws their hover backgrounds.
    color: "#00000000",
    symbolColor: nativeTheme.shouldUseDarkColors ? "#d4d4d4" : "#18181b",
    height: TITLE_BAR_HEIGHT,
  };
}

/** Windows: recolour the window controls when the theme changes. */
export function updateTitleBarOverlays() {
  if (process.platform !== "win32") return;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.setTitleBarOverlay(titleBarOverlay());
  }
}

/** `initialPath`: a client path to open first (a `recordbase://` launch link). */
export function createWindow(initialPath?: string | null): BrowserWindow {
  const material = hasWindowMaterial();
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: "Recordbase",
    // Like orchestrator-desktop, the client's tab bar is the title bar.
    // macOS: hidden title bar with traffic lights over window vibrancy.
    // Windows: hidden title bar with the native window controls overlaid at the
    // right, over Mica on Windows 11 22H2+ (solid before that). No
    // `transparent: true` there: it breaks the backdrop and native resizing.
    // Elsewhere: a regular frame.
    ...(process.platform === "darwin"
      ? {
          titleBarStyle: "hiddenInset" as const,
          trafficLightPosition: { x: 16, y: 13 },
          transparent: true,
          backgroundColor: "#00000000",
          vibrancy: "under-window" as const,
        }
      : process.platform === "win32"
        ? {
            titleBarStyle: "hidden" as const,
            titleBarOverlay: titleBarOverlay(),
            ...(material
              ? { backgroundMaterial: "mica" as const, backgroundColor: "#00000000" }
              : { backgroundColor: solidBackground() }),
          }
        : { backgroundColor: solidBackground() }),
    webPreferences: {
      preload: PRELOAD,
      partition: CLIENT_PARTITION,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
      // For the preload: the client origin (only its pages get the bridge), and
      // whether to tag <html> with `desktop-vibrancy`.
      additionalArguments: [
        `${CLIENT_ORIGIN_ARG}=${originOf(clientUrl()) ?? ""}`,
        ...(material ? [WINDOW_MATERIAL_ARG] : []),
      ],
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
  // A launch link opens its page first, if it is one a link may open.
  const launchLink = initialPath ? clientLink(initialPath, clientUrl()) : null;
  void win.loadURL(launchLink?.url ?? clientUrl());
  return win;
}
