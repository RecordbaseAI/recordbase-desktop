import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from "electron";
import { IPC, type DesktopCommand } from "@shared/ipc-contract";
import { showsClient } from "./client-page";
import { strings } from "./i18n";

/**
 * Tab commands are handled by recordbase-web's own tabs (lib/desktop-shell.ts).
 * Only a client page receives them. On any other page (the offline page), ⌘W
 * closes the window, as it does in the client when no tab is open.
 */
export function sendCommand(command: DesktopCommand, win = BrowserWindow.getFocusedWindow()) {
  if (!win || win.isDestroyed()) return;
  if (showsClient(win.webContents)) win.webContents.send(IPC.command, command);
  else if (command.type === "close-tab") win.close();
}

function item(label: string, accelerator: string | undefined, command: DesktopCommand): MenuItemConstructorOptions {
  return { label, accelerator, click: (_item, win) => sendCommand(command, win as BrowserWindow | undefined) };
}

/** A second shortcut for the same command: hidden; macOS still honours its accelerator. */
function alias(accelerator: string, command: DesktopCommand): MenuItemConstructorOptions {
  return { ...item(accelerator, accelerator, command), visible: false, acceleratorWorksWhenHidden: true };
}

function historyItem(label: string, accelerator: string, direction: "back" | "forward"): MenuItemConstructorOptions {
  return {
    label,
    accelerator,
    click: (_item, win) => {
      const history = (win as BrowserWindow | undefined)?.webContents.navigationHistory;
      if (!history) return;
      if (direction === "back" && history.canGoBack()) history.goBack();
      if (direction === "forward" && history.canGoForward()) history.goForward();
    },
  };
}

export function installMenu() {
  const isMac = process.platform === "darwin";
  const t = strings().menu;

  const selectTab: MenuItemConstructorOptions[] = Array.from({ length: 9 }, (_, i) =>
    item(i === 8 ? t.lastTab : t.tab(i + 1), `CmdOrCtrl+${i + 1}`, { type: "select-tab", index: i + 1 }),
  );

  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: "appMenu" as const }] : []),
    {
      label: t.file,
      submenu: [
        item(t.newTab, "CmdOrCtrl+T", { type: "new-tab" }),
        { type: "separator" },
        item(t.closeTab, "CmdOrCtrl+W", { type: "close-tab" }),
        { label: t.closeWindow, accelerator: "CmdOrCtrl+Shift+W", role: "close" },
        ...(isMac ? [] : [{ type: "separator" as const }, { role: "quit" as const }]),
      ],
    },
    { role: "editMenu" },
    {
      label: t.view,
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" as const }]),
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: t.history,
      submenu: [historyItem(t.back, "CmdOrCtrl+[", "back"), historyItem(t.forward, "CmdOrCtrl+]", "forward")],
    },
    {
      label: t.window,
      submenu: [
        { role: "minimize" },
        { role: "zoom" },
        { type: "separator" },
        item(t.showNextTab, "Ctrl+Tab", { type: "next-tab" }),
        alias("CmdOrCtrl+Shift+]", { type: "next-tab" }),
        alias("CmdOrCtrl+Alt+Right", { type: "next-tab" }),
        item(t.showPreviousTab, "Ctrl+Shift+Tab", { type: "previous-tab" }),
        alias("CmdOrCtrl+Shift+[", { type: "previous-tab" }),
        alias("CmdOrCtrl+Alt+Left", { type: "previous-tab" }),
        { label: t.selectTab, submenu: selectTab },
        ...(isMac ? [{ type: "separator" as const }, { role: "front" as const }] : []),
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
