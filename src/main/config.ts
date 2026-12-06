import { app } from "electron";

const DEV_CLIENT_URL = "http://localhost:3100";
const PROD_CLIENT_URL = "https://app.recordbase.ai";
const PROD_AUTH_URL = "https://auth.recordbase.ai";

function pick(...values: (string | undefined)[]): string | undefined {
  return values.map((v) => v?.trim()).find((v) => v);
}

/** recordbase-web origin. `RECORDBASE_CLIENT_URL` at runtime overrides the build-time value. */
export function clientUrl(): string {
  return (
    pick(process.env.RECORDBASE_CLIENT_URL, import.meta.env.MAIN_VITE_RECORDBASE_CLIENT_URL) ??
    (app.isPackaged ? PROD_CLIENT_URL : DEV_CLIENT_URL)
  );
}

/** Sign-in site (recordbase-auth). Local dev signs in through it too unless overridden. */
export function authUrl(): string {
  return pick(process.env.RECORDBASE_AUTH_URL, import.meta.env.MAIN_VITE_RECORDBASE_AUTH_URL) ?? PROD_AUTH_URL;
}

/** Persistent session for the client so sign-in survives restarts. */
export const CLIENT_PARTITION = "persist:recordbase";
