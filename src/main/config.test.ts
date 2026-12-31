import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const electron = vi.hoisted(() => ({ app: { isPackaged: false } }));
vi.mock("electron", () => electron);

const DEV = "http://localhost:3100";
const PROD = "https://app.recordbase.ai";

/** `clientUrl()` from a fresh copy of the module: it reads the settings once. */
async function clientUrl(options: { packaged: boolean; runtime?: string; buildTime?: string }): Promise<string> {
  vi.resetModules();
  electron.app.isPackaged = options.packaged;
  vi.stubEnv("RECORDBASE_CLIENT_URL", options.runtime ?? "");
  vi.stubEnv("MAIN_VITE_RECORDBASE_CLIENT_URL", options.buildTime ?? "");
  const config = await import("./config");
  return config.clientUrl();
}

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("clientUrl", () => {
  it("defaults to the dev server in development and to the hosted client when packaged", async () => {
    expect(await clientUrl({ packaged: false })).toBe(DEV);
    expect(await clientUrl({ packaged: true })).toBe(PROD);
    expect(warn).not.toHaveBeenCalled();
  });

  it("uses an https override in any build", async () => {
    expect(await clientUrl({ packaged: true, runtime: "https://recordbase.example.com" })).toBe(
      "https://recordbase.example.com",
    );
    expect(await clientUrl({ packaged: false, runtime: " https://staging.recordbase.example " })).toBe(
      "https://staging.recordbase.example",
    );
    expect(await clientUrl({ packaged: true, buildTime: "https://recordbase.example.com" })).toBe(
      "https://recordbase.example.com",
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it("prefers the runtime override to the build-time one", async () => {
    expect(await clientUrl({ packaged: true, runtime: "https://a.example", buildTime: "https://b.example" })).toBe(
      "https://a.example",
    );
  });

  it("lets a development build use http on this machine only", async () => {
    expect(await clientUrl({ packaged: false, runtime: "http://localhost:4000" })).toBe("http://localhost:4000");
    expect(await clientUrl({ packaged: false, runtime: "http://127.0.0.1:4000" })).toBe("http://127.0.0.1:4000");
    expect(warn).not.toHaveBeenCalled();
    expect(await clientUrl({ packaged: false, runtime: "http://192.168.1.10:3100" })).toBe(DEV);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("ignores an override that is not https in a packaged build", async () => {
    for (const value of [
      "http://localhost:3100",
      "http://recordbase.example.com",
      "file:///Users/me/client/index.html",
      "javascript:alert(1)",
      "recordbase.example.com",
      "not a url",
    ]) {
      warn.mockClear();
      expect(await clientUrl({ packaged: true, runtime: value }), value).toBe(PROD);
      expect(warn, value).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0]), value).toContain("RECORDBASE_CLIENT_URL");
    }
  });

  it("falls back to the build-time value when the runtime one is ignored", async () => {
    expect(await clientUrl({ packaged: true, runtime: "http://recordbase.example", buildTime: "https://b.example" })).toBe(
      "https://b.example",
    );
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
