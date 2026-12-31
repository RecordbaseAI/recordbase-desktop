import type { IpcMainEvent, WebContents, WebFrameMain } from "electron";
import { describe, expect, it, vi } from "vitest";

vi.mock("./config", () => ({ clientUrl: () => "https://app.recordbase.ai" }));

import { fromClient, isClientFrame, showsClient } from "./client-page";

type FakeFrame = {
  isDestroyed: () => boolean;
  parent: FakeFrame | null;
  processId: number;
  frameToken: string;
  origin: string;
};

function frame(overrides: Partial<FakeFrame> = {}): WebFrameMain {
  const fake: FakeFrame = {
    isDestroyed: () => false,
    parent: null,
    processId: 7,
    frameToken: "main",
    origin: "https://app.recordbase.ai",
    ...overrides,
  };
  return fake as unknown as WebFrameMain;
}

function contents(mainFrame: WebFrameMain, destroyed = false): WebContents {
  return { isDestroyed: () => destroyed, mainFrame } as unknown as WebContents;
}

describe("isClientFrame", () => {
  it("accepts the window's main frame on the client origin", () => {
    const main = frame();
    expect(isClientFrame(main, contents(main))).toBe(true);
    expect(showsClient(contents(main))).toBe(true);
  });

  it("rejects a missing frame", () => {
    expect(isClientFrame(null, contents(frame()))).toBe(false);
    expect(isClientFrame(undefined, contents(frame()))).toBe(false);
  });

  it("rejects pages of other origins", () => {
    for (const origin of ["https://example.com", "http://app.recordbase.ai", "https://app.recordbase.ai:8443", "null"]) {
      const main = frame({ origin });
      expect(isClientFrame(main, contents(main)), origin).toBe(false);
      expect(showsClient(contents(main)), origin).toBe(false);
    }
  });

  it("rejects a frame embedded in the page, even on the client origin", () => {
    const main = frame();
    const embedded = frame({ parent: main as unknown as FakeFrame, frameToken: "embedded" });
    expect(isClientFrame(embedded, contents(main))).toBe(false);
  });

  it("rejects a frame that is no longer the window's main frame", () => {
    const main = frame();
    expect(isClientFrame(frame({ frameToken: "earlier" }), contents(main))).toBe(false);
    expect(isClientFrame(frame({ processId: 8 }), contents(main))).toBe(false);
  });

  it("rejects destroyed frames and windows", () => {
    const main = frame();
    expect(isClientFrame(frame({ isDestroyed: () => true }), contents(main))).toBe(false);
    expect(isClientFrame(main, contents(main, true))).toBe(false);
    expect(showsClient(contents(main, true))).toBe(false);
  });

  it("rejects a frame that goes away while it is checked", () => {
    const main = frame();
    const gone = frame();
    Object.defineProperty(gone, "origin", {
      get() {
        throw new Error("Render frame was disposed");
      },
    });
    expect(isClientFrame(gone, contents(main))).toBe(false);
  });
});

describe("fromClient", () => {
  it("checks the frame that sent the message", () => {
    const main = frame();
    const sender = contents(main);
    const event = (senderFrame: WebFrameMain | null) => ({ sender, senderFrame }) as unknown as IpcMainEvent;
    expect(fromClient(event(main))).toBe(true);
    expect(fromClient(event(null))).toBe(false);
    expect(fromClient(event(frame({ parent: main as unknown as FakeFrame, frameToken: "embedded" })))).toBe(false);
  });

  it("refuses a message whose sender can't be read", () => {
    const event = {
      sender: contents(frame()),
      get senderFrame(): WebFrameMain {
        throw new Error("Object has been destroyed");
      },
    } as unknown as IpcMainEvent;
    expect(fromClient(event)).toBe(false);
  });
});
