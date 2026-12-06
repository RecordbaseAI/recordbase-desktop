import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from "electron";
import { IPC, type DesktopCommand } from "@shared/ipc-contract";

/** Tab commands are handled by recordbase-web's own tabs (lib/desktop-shell.ts). */
export function sendCommand(command: DesktopCommand, win = BrowserWindow.getFocusedWindow()) {
  win?.webContents.send(IPC.command, command);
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

  const selectTab: MenuItemConstructorOptions[] = Array.from({ length: 9 }, (_, i) =>
    item(i === 8 ? "Last Tab" : `Tab ${i + 1}`, `CmdOrCtrl+${i + 1}`, { type: "select-tab", index: i + 1 }),
  );

  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: "appMenu" as const }] : []),
    {
      label: "File",
      submenu: [
        item("New Tab", "CmdOrCtrl+T", { type: "new-tab" }),
        { type: "separator" },
        item("Close Tab", "CmdOrCtrl+W", { type: "close-tab" }),
        { label: "Close Window", accelerator: "CmdOrCtrl+Shift+W", role: "close" },
        ...(isMac ? [] : [{ type: "separator" as const }, { role: "quit" as const }]),
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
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
      label: "History",
      submenu: [historyItem("Back", "CmdOrCtrl+[", "back"), historyItem("Forward", "CmdOrCtrl+]", "forward")],
    },
    {
      label: "Window",
      submenu: [
        { role: "minimize" },
        { role: "zoom" },
        { type: "separator" },
        item("Show Next Tab", "Ctrl+Tab", { type: "next-tab" }),
        alias("CmdOrCtrl+Shift+]", { type: "next-tab" }),
        alias("CmdOrCtrl+Alt+Right", { type: "next-tab" }),
        item("Show Previous Tab", "Ctrl+Shift+Tab", { type: "previous-tab" }),
        alias("CmdOrCtrl+Shift+[", { type: "previous-tab" }),
        alias("CmdOrCtrl+Alt+Left", { type: "previous-tab" }),
        { label: "Select Tab", submenu: selectTab },
        ...(isMac ? [{ type: "separator" as const }, { role: "front" as const }] : []),
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
