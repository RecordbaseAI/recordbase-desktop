import { EventEmitter, once } from "node:events";
import http from "node:http";
import net from "node:net";
import type { WebContents } from "electron";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  app: { isPackaged: false, isReady: () => false, getLocale: () => "en", focus: () => {} },
  BrowserWindow: { getAllWindows: () => [] },
  shell: { openExternal: async () => {} },
}));

import { beginSignIn, cancelSignIn, waitSignIn } from "./sign-in";

let nextId = 1;

/** A stand-in for the page's WebContents. Like the real one, its id can't be read once it is destroyed. */
function page() {
  const id = nextId++;
  let destroyed = false;
  const emitter = new EventEmitter();
  Object.defineProperty(emitter, "id", {
    get() {
      if (destroyed) throw new Error("Object has been destroyed");
      return id;
    },
  });
  return {
    contents: emitter as unknown as WebContents,
    listeners: () => emitter.listenerCount("destroyed"),
    destroy() {
      destroyed = true;
      emitter.emit("destroyed");
    },
  };
}

/** Send a raw request line and return the status line of the answer. */
function statusOf(port: number, requestLine: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, "127.0.0.1", () => socket.write(`${requestLine}\r\nHost: 127.0.0.1\r\n\r\n`));
    let data = "";
    socket.on("data", (chunk) => {
      data += chunk;
      socket.end();
    });
    socket.on("close", () => resolve(data.split("\r\n")[0] ?? ""));
    socket.on("error", reject);
  });
}

afterEach(() => {
  cancelSignIn();
  vi.restoreAllMocks();
});

describe("sign-in loopback listener", () => {
  it("hands the code from the browser to the page that is waiting", async () => {
    const { contents } = page();
    const begin = await beginSignIn(contents);
    if (!begin.ok) throw new Error(begin.error);
    const waiting = waitSignIn(contents);
    const response = await fetch(`${begin.redirectUri}&code=the-code&state=the-state`);
    expect(response.status).toBe(200);
    expect(await waiting).toEqual({ ok: true, code: "the-code", state: "the-state" });
  });

  it("answers 400 to a request target that is not a URL, and keeps listening", async () => {
    const { contents } = page();
    const begin = await beginSignIn(contents);
    if (!begin.ok) throw new Error(begin.error);
    const port = Number(new URL(begin.redirectUri).port);
    expect(await statusOf(port, "GET // HTTP/1.1")).toBe("HTTP/1.1 400 Bad Request");
    expect(await statusOf(port, "GET /elsewhere HTTP/1.1")).toBe("HTTP/1.1 404 Not Found");
    expect((await fetch(begin.redirectUri.replace(/s=[^&]+/, "s=wrong"))).status).toBe(400);
  });

  it("keeps one listener when the same page starts twice in a row", async () => {
    const created = vi.spyOn(http, "createServer");
    const { contents } = page();
    const [first, second] = await Promise.all([beginSignIn(contents), beginSignIn(contents)]);
    expect(first.ok).toBe(false);
    expect(second.ok).toBe(true);
    const [firstServer, secondServer] = created.mock.results.map((result) => result.value as http.Server);
    if (firstServer?.listening) await once(firstServer, "close");
    expect(firstServer?.listening).toBe(false);
    expect(secondServer?.listening).toBe(true);
  });

  it("tells another page that a sign-in is running, even while it is still starting", async () => {
    const starting = beginSignIn(page().contents);
    expect(await beginSignIn(page().contents)).toMatchObject({ ok: false, busy: true });
    expect((await starting).ok).toBe(true);
  });

  it("cancels the sign-in of a page that is closed, with one listener per page", async () => {
    const owner = page();
    for (let i = 0; i < 3; i++) expect((await beginSignIn(owner.contents)).ok).toBe(true);
    expect(owner.listeners()).toBe(1);

    const waiting = waitSignIn(owner.contents);
    expect(() => owner.destroy()).not.toThrow();
    expect(await waiting).toMatchObject({ ok: false, cancelled: true });
    // Nothing is left running: another page can start.
    expect((await beginSignIn(page().contents)).ok).toBe(true);
  });
});
