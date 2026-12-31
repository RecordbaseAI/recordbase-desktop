import type { IpcMainEvent, IpcMainInvokeEvent, WebContents, WebFrameMain } from "electron";
import { originOf } from "@shared/urls";
import { clientUrl } from "./config";

/**
 * Whether `frame` is the client's page in `contents`: the window's main frame,
 * on the client origin. Frames embedded in the page, pages of any other origin
 * (the offline page) and frames that have been navigated away are not.
 */
export function isClientFrame(frame: WebFrameMain | null | undefined, contents: WebContents): boolean {
  try {
    if (!frame || frame.isDestroyed() || contents.isDestroyed()) return false;
    const main = contents.mainFrame;
    return (
      frame.parent === null &&
      frame.processId === main.processId &&
      frame.frameToken === main.frameToken &&
      frame.origin === originOf(clientUrl())
    );
  } catch {
    // The frame went away while it was being checked.
    return false;
  }
}

/** Whether the window shows a client page right now. */
export function showsClient(contents: WebContents): boolean {
  return !contents.isDestroyed() && isClientFrame(contents.mainFrame, contents);
}

/** Whether an IPC message was sent by the client's page (see `isClientFrame`). */
export function fromClient(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  try {
    return isClientFrame(event.senderFrame, event.sender);
  } catch {
    return false;
  }
}
