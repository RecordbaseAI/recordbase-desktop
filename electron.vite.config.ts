import path from "node:path";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";

const shared = path.resolve(import.meta.dirname, "src/shared");

// No renderer of our own: the window loads recordbase-web (see src/main/window.ts).
export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { "@shared": shared } },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { "@shared": shared } },
    build: {
      // Sandboxed preloads can only `require("electron")`: one self-contained file.
      isolatedEntries: true,
      rollupOptions: { input: { client: path.resolve(import.meta.dirname, "src/preload/client.ts") } },
    },
  },
});
