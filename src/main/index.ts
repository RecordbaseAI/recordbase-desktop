import path from "node:path";
import { app, BrowserWindow, ipcMain, nativeTheme } from "electron";
import { IPC, SIGN_IN, type ThemeSource } from "@shared/ipc-contract";
import { fromClient } from "./client-page";
import { handleSecondInstance, registerDeepLinks, takeLaunchPath } from "./deep-link";
import { installMenu } from "./menu";
import { beginSignIn, cancelSignIn, openSignIn, waitSignIn } from "./sign-in";
import { createWindow, installSessionPolicy, updateTitleBarOverlays } from "./window";

const THEME_SOURCES = new Set<ThemeSource>(["system", "light", "dark"]);

function registerIpc() {
  // Every handler checks `fromClient`: the frame that sent the message must be
  // the window's main frame, on the client origin.
  ipcMain.on(IPC.closeWindow, (event) => {
    if (fromClient(event)) BrowserWindow.fromWebContents(event.sender)?.close();
  });

  // Window vibrancy / Mica follows the client's theme setting ("system" tracks
  // the OS); on Windows the window controls are recoloured to match.
  ipcMain.on(IPC.themeSource, (event, source: unknown) => {
    if (fromClient(event) && THEME_SOURCES.has(source as ThemeSource)) nativeTheme.themeSource = source as ThemeSource;
  });
  nativeTheme.on("updated", updateTitleBarOverlays);

  // Only recordbase-web pages may sign in.
  const refused = { ok: false as const, error: "Sign-in isn't available here." };

  ipcMain.handle(SIGN_IN.begin, (event) => (fromClient(event) ? beginSignIn(event.sender) : refused));
  ipcMain.handle(SIGN_IN.open, (event, url: unknown) =>
    fromClient(event) && typeof url === "string" ? openSignIn(event.sender, url) : refused,
  );
  ipcMain.handle(SIGN_IN.wait, (event) => (fromClient(event) ? waitSignIn(event.sender) : refused));
  ipcMain.handle(SIGN_IN.cancel, (event) => {
    if (fromClient(event)) cancelSignIn(event.sender);
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  registerDeepLinks();

  app.on("second-instance", (_event, argv) => {
    if (handleSecondInstance(argv)) return;
    const [win] = BrowserWindow.getAllWindows();
    if (!win) return void createWindow();
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  void app.whenReady().then(() => {
    // Packaged builds get the icon from build/icon.icns; `pnpm dev` runs the
    // stock Electron.app, so set the dock icon by hand.
    if (!app.isPackaged && process.platform === "darwin") {
      app.dock?.setIcon(path.join(app.getAppPath(), "build/icon.png"));
    }
    installSessionPolicy();
    installMenu();
    registerIpc();
    createWindow(takeLaunchPath());
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("before-quit", () => cancelSignIn());

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
