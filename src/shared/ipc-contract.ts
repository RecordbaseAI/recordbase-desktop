/** IPC between the main process and recordbase-web (through `src/preload/client.ts`). */

export const IPC = {
  /** main → client: a menu / keyboard command for the client's tabs. */
  command: "recordbase:command",
  /** main → client: the window entered or left full screen (traffic lights hide). */
  fullScreen: "recordbase:full-screen",
  /** client → main: close the window (⌘W with no tab left). */
  closeWindow: "recordbase:close-window",
  /** client → main: the client's theme setting, so vibrancy matches it. */
  themeSource: "recordbase:theme-source",
} as const;

/** Client → main (invoke): sign in through the system browser. See `src/main/sign-in.ts`. */
export const SIGN_IN = {
  begin: "recordbase:sign-in:begin",
  open: "recordbase:sign-in:open",
  /** Wait for an emailed link (sign-up confirmation, password reset) to come back. */
  wait: "recordbase:sign-in:wait",
  cancel: "recordbase:sign-in:cancel",
} as const;

/** Mirrors recordbase-web `DesktopCommand` (lib/desktop-shell.ts). */
export type DesktopCommand =
  | { type: "new-tab" }
  | { type: "close-tab" }
  | { type: "next-tab" }
  | { type: "previous-tab" }
  /** 1-based; 9 selects the last tab, like browsers. */
  | { type: "select-tab"; index: number }
  /** A client link opened with target=_blank / window.open (path + search + hash). */
  | { type: "open-url"; path: string };

export type ThemeSource = "system" | "light" | "dark";

export type SignInBeginResult =
  | { ok: true; redirectUri: string }
  /** `busy`: another sign-in is already running. */
  | { ok: false; error: string; busy?: boolean };

export type SignInOpenResult =
  | { ok: true; code: string; state: string }
  | { ok: false; error: string; cancelled?: boolean };
