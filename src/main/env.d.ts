/// <reference types="electron-vite/node" />

interface ImportMetaEnv {
  readonly MAIN_VITE_RECORDBASE_CLIENT_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
