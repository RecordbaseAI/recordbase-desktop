import os from "node:os";

/**
 * The client's tab bar (the window's title bar). Keep in step with
 * `--desktop-title-bar-height` / `--height-app-tabbar` in recordbase-web
 * `src/styles/globals.css`. Also the height of the Windows window controls.
 */
export const TITLE_BAR_HEIGHT = 40;

/** Windows 11 22H2: the first build with Mica as a window backdrop. */
const MICA_MIN_BUILD = 22621;

/**
 * Whether the window has a translucent system material behind the client:
 * vibrancy on macOS, Mica on Windows 11 22H2 and later. Windows 10 and older
 * Windows 11 builds get a solid background with the same layout.
 */
export function hasWindowMaterial(): boolean {
  if (process.platform === "darwin") return true;
  if (process.platform !== "win32") return false;
  // os.release() on Windows: "10.0.<build>".
  const build = Number(os.release().split(".")[2]);
  return Number.isFinite(build) && build >= MICA_MIN_BUILD;
}
