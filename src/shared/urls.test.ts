import { describe, expect, it } from "vitest";
import { deepLinkPath, isClientUrl, navigationDecision, resolveClientUrl } from "./urls";

const clientUrl = "https://app.recordbase.ai";
const origins = { clientUrl, authUrl: "https://auth.recordbase.ai" };

describe("isClientUrl", () => {
  it("matches the client origin only", () => {
    expect(isClientUrl("https://app.recordbase.ai/workspaces/w1", clientUrl)).toBe(true);
    expect(isClientUrl("https://evil.example/app.recordbase.ai", clientUrl)).toBe(false);
    expect(isClientUrl("javascript:alert(1)", clientUrl)).toBe(false);
  });
});

describe("resolveClientUrl", () => {
  it("resolves relative paths against the client", () => {
    expect(resolveClientUrl("/workspaces/w1/vault", clientUrl)).toBe(
      "https://app.recordbase.ai/workspaces/w1/vault",
    );
  });
  it("rejects other origins", () => {
    expect(resolveClientUrl("https://example.com", clientUrl)).toBeNull();
  });
});

describe("navigationDecision", () => {
  it("keeps the client and sign-in site in the tab", () => {
    expect(navigationDecision(`${clientUrl}/`, "https://auth.recordbase.ai/login", origins)).toBe("allow");
    expect(navigationDecision("https://auth.recordbase.ai/login", `${clientUrl}/auth/callback`, origins)).toBe(
      "allow",
    );
  });
  it("lets sign-in flows leave for identity providers", () => {
    expect(
      navigationDecision("https://auth.recordbase.ai/login", "https://accounts.google.com/o/oauth2", origins),
    ).toBe("allow");
  });
  it("sends other sites from the client to the browser", () => {
    expect(navigationDecision(`${clientUrl}/workspaces/w1`, "https://example.com", origins)).toBe("external");
    expect(navigationDecision(`${clientUrl}/`, "mailto:a@b.c", origins)).toBe("external");
  });
});

describe("deepLinkPath", () => {
  const link = (path: string) => `recordbase://open?path=${encodeURIComponent(path)}`;
  it("returns the client path a link asks for", () => {
    expect(deepLinkPath(link("/onboarding/workspace/plans?workspace_id=w1&billing=success"), clientUrl)).toBe(
      "/onboarding/workspace/plans?workspace_id=w1&billing=success",
    );
    expect(deepLinkPath("recordbase://open", clientUrl)).toBe("/");
  });
  it("rejects other schemes, actions and sites", () => {
    expect(deepLinkPath("https://open?path=/", clientUrl)).toBeNull();
    expect(deepLinkPath("recordbase://delete?path=/", clientUrl)).toBeNull();
    expect(deepLinkPath(link("//evil.example/x"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("https://evil.example/x"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("javascript:alert(1)"), clientUrl)).toBeNull();
  });
});
