# recordbase-desktop

Electron app for [recordbase-web](../web), for macOS and Windows. The window loads the client directly, and the client's own tab bar (tabs, split view, chat tabs, drag to reorder or split) is the window's title bar, like orchestrator-desktop. The sidebar and tab bar are translucent over the window's system material: vibrancy on macOS, Mica on Windows 11 22H2 and later. Windows 10 and older Windows 11 builds get the same layout on a solid background.

## Run

```sh
pnpm install
pnpm --dir ../web dev   # client on :3100
pnpm dev
```

If `pnpm dev` fails with `Electron uninstall`, run `node node_modules/electron/install.js` once. Restart `pnpm dev` after changing `src/main` or `src/preload`; those don't hot-reload.

- Client origin: `http://localhost:3100` in dev and `https://app.recordbase.ai` when packaged. Override it with `MAIN_VITE_RECORDBASE_CLIENT_URL` at build time or `RECORDBASE_CLIENT_URL` at runtime (see `.env.example`). It must be `https`; `pnpm dev` also accepts `http` on localhost. Anything else is ignored with a warning.
- `pnpm test`: URL policy. `pnpm dist`: macOS DMGs and zips (Apple silicon and Intel) in `dist/`. `pnpm dist:win`: Windows installers (x64 and arm64) in `dist/`. Run it on Windows (or let CI do it): electron-builder's macOS `makensis` is Intel-only, so on Apple silicon it needs Rosetta.

## Release

Every push to `main` publishes a GitHub release (`.github/workflows/release.yml`). The version is `<major.minor from package.json>.<run number>`, and the release holds:

- `Recordbase-arm64.dmg` and `Recordbase-x64.dmg`: the downloads. The names have no version, so these links always serve the newest build:
  - https://github.com/RecordbaseAI/recordbase-desktop/releases/latest/download/Recordbase-arm64.dmg
  - https://github.com/RecordbaseAI/recordbase-desktop/releases/latest/download/Recordbase-x64.dmg
- `Recordbase-Setup-x64.exe` and `Recordbase-Setup-arm64.exe`: the Windows installers (one-click, per user, no admin rights), also at unversioned `.../releases/latest/download/` links.
- The zips, blockmaps and `latest-mac.yml`, for auto-updates. Windows has no `latest.yml` yet: the app has no auto-updater.

The workflow builds macOS and Windows in parallel and publishes one release once both are done.

recordbase-web offers the download at `/recordbase/mac` (`?arch=intel` for Intel) and `/recordbase/windows` (`?arch=arm64` for Arm), in Settings → Help, and once after onboarding.

Builds are unsigned until there's an Apple Developer ID and a Windows code-signing certificate:
- The first time it opens, macOS blocks the app: go to System Settings → Privacy & Security and click **Open Anyway**.
- Windows SmartScreen shows "Windows protected your PC": click **More info**, then **Run anyway**.

To build locally without publishing: `CSC_IDENTITY_AUTO_DISCOVERY=false pnpm dist` (or `dist:win`).

## How it fits together

- **main** (`src/main`):
  - `window.ts`: the window.
    - macOS: a hidden title bar with traffic lights at (16, 13) and `under-window` vibrancy.
    - Windows: a hidden title bar with the native window controls overlaid at the right of the tab bar (`titleBarOverlay`, 40px, recoloured with the theme) and a Mica backdrop (`backgroundMaterial`). No `transparent: true`: it breaks Mica and native resizing.
    - `platform.ts` decides whether there's a material (Mica needs build 22621+) and passes `--recordbase-window-material` to the preload.
    - Links to the client stay in the app; other sites open in the browser. Only the client origin loads in the window: links and redirects to other sites are stopped (`will-navigate`, `will-redirect`), and so is any other page request (`webRequest.onBeforeRequest`).
    - `recordbase://open?path=…` links (`deep-link.ts`) and `target=_blank` links open client pages, except the sign-in routes (`/login`, `/auth/…`, `/signin…`): only the client goes to those.
    - Permissions, the context menu, an offline page with Try again, and swipe / mouse back-forward.
  - `menu.ts`: the app menu. Tab shortcuts go to the client as commands.
  - `sign-in.ts`: browser sign-in (see below).
- **preload** (`src/preload/client.ts`):
  - Tags `<html>` with `desktop-shell`, `platform-<os>`, `desktop-vibrancy` (when main passes `--recordbase-window-material`) and `desktop-full-screen`.
  - Exposes `window.recordbaseDesktop`: `onCommand`, `closeWindow` and `signIn`. Only pages on the client origin get it, and main only accepts its messages from the client's top frame.
  - Reports the client's theme setting, so the vibrancy / Mica and the Windows window controls match it.
- **recordbase-web**:
  - `lib/desktop-shell.ts`: the bridge.
  - `src/styles/globals.css` ("recordbase-desktop window chrome"):
    - the tab bar is the drag region;
    - macOS: a 40px band at the top of the sidebar holds the traffic lights, and the first tab bar moves right when the sidebar is too narrow for them;
    - Windows: the rightmost tab bar leaves room at the right for the window controls (`env(titlebar-area-*)`);
    - the sidebar and tab bar are translucent.
  - `WorkspaceShell`: handles the menu commands.

All of it is gated on the bridge, so the client is unchanged in a browser.

## Sign-in

Google blocks sign-in inside embedded browsers, and passkeys need a real browser, so sign-in runs in the default browser:

1. The client's login page calls `recordbaseDesktop.signIn.begin()`. Main starts a listener at `http://127.0.0.1:<random port>/callback?s=<state>`.
2. The client opens recordbase-auth `/authorize?client_id=recordbase-desktop&redirect_uri=<that loopback>` with its own PKCE challenge, through `signIn.open(url)`.
3. The auth site redirects the browser to the loopback address. Main focuses the app and hands `code` and `state` to the client, which redeems them.

recordbase-auth must know the `recordbase-desktop` client (`shared/clients.ts`), so deploy it before using a packaged build.

## Shortcuts

On Windows, ⌘ is Ctrl (the window has no visible menu bar).

| | |
| --- | --- |
| New tab / close tab | ⌘T / ⌘W (no tab open: closes the window) |
| Next / previous tab | ⌃Tab, ⇧⌘], ⌥⌘→ / ⌃⇧Tab, ⇧⌘[, ⌥⌘← |
| Select tab 1–8 / last | ⌘1–⌘8 / ⌘9 |
| Back / forward | ⌘[ / ⌘], or swipe |
| Reload / zoom | ⌘R / ⌘+ ⌘- ⌘0 |
