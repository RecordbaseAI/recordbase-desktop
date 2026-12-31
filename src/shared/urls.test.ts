import { describe, expect, it } from "vitest";
import { clientLink, deepLinkPath, isClientUrl, navigationDecision, resolveClientUrl } from "./urls";

const clientUrl = "https://app.recordbase.ai";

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
  it("keeps the client in the window", () => {
    expect(navigationDecision(`${clientUrl}/workspaces/w1`, clientUrl)).toBe("allow");
    expect(navigationDecision(`${clientUrl}/auth/callback?code=c`, clientUrl)).toBe("allow");
  });
  it("sends every other site to the browser, the sign-in site included", () => {
    expect(navigationDecision("https://example.com", clientUrl)).toBe("external");
    expect(navigationDecision("https://auth.recordbase.ai/login", clientUrl)).toBe("external");
    expect(navigationDecision("https://accounts.google.com/o/oauth2", clientUrl)).toBe("external");
    expect(navigationDecision("http://app.recordbase.ai/", clientUrl)).toBe("external");
    expect(navigationDecision("https://app.recordbase.ai.example.com/", clientUrl)).toBe("external");
  });
  it("sends anything that is not a web page out as well", () => {
    expect(navigationDecision("mailto:a@b.c", clientUrl)).toBe("external");
    expect(navigationDecision("data:text/html,hello", clientUrl)).toBe("external");
    expect(navigationDecision("javascript:alert(1)", clientUrl)).toBe("external");
  });
});

describe("clientLink", () => {
  it("gives the path for the router and the URL to load", () => {
    expect(clientLink("/workspaces/w1/vault?tab=files#top", clientUrl)).toEqual({
      path: "/workspaces/w1/vault?tab=files#top",
      url: "https://app.recordbase.ai/workspaces/w1/vault?tab=files#top",
    });
    expect(clientLink("https://app.recordbase.ai/workspaces/w1", clientUrl)).toEqual({
      path: "/workspaces/w1",
      url: "https://app.recordbase.ai/workspaces/w1",
    });
    expect(clientLink("/", clientUrl)).toEqual({ path: "/", url: "https://app.recordbase.ai/" });
  });
  it("rejects other sites", () => {
    expect(clientLink("https://evil.example/x", clientUrl)).toBeNull();
    expect(clientLink("//evil.example/x", clientUrl)).toBeNull();
    expect(clientLink("javascript:alert(1)", clientUrl)).toBeNull();
  });
  it("rejects client URLs whose path would read as another host", () => {
    expect(clientLink("https://app.recordbase.ai//evil.example/x", clientUrl)).toBeNull();
    expect(clientLink("https://app.recordbase.ai/.//evil.example/x", clientUrl)).toBeNull();
    expect(clientLink("/x/..//evil.example/x", clientUrl)).toBeNull();
  });
  it("rejects sign-in routes", () => {
    for (const path of [
      "/login",
      "/login/",
      "/login?next=%2Fworkspaces",
      "/LOGIN",
      "/%6Cogin",
      "/auth",
      "/auth/callback?code=c&state=s",
      "/Auth/Callback?code=c&state=s",
      "/x/../auth/callback?code=c",
      "/signin",
      "/signin/authorize?client_id=recordbase-client",
      "/signin-with-email",
      "https://app.recordbase.ai/auth/callback?code=c&state=s",
    ]) {
      expect(clientLink(path, clientUrl), path).toBeNull();
    }
  });
  it("keeps pages that only look like sign-in routes", () => {
    expect(clientLink("/authors", clientUrl)?.path).toBe("/authors");
    expect(clientLink("/logins", clientUrl)?.path).toBe("/logins");
    expect(clientLink("/workspaces/w1/settings/login", clientUrl)?.path).toBe("/workspaces/w1/settings/login");
    expect(clientLink("/workspaces?next=/login", clientUrl)?.path).toBe("/workspaces?next=/login");
  });
});

describe("deepLinkPath", () => {
  const link = (path: string) => `recordbase://open?path=${encodeURIComponent(path)}`;
  it("returns the client path a link asks for", () => {
    expect(deepLinkPath(link("/onboarding/workspace/plans?workspace_id=w1&billing=success"), clientUrl)).toBe(
      "/onboarding/workspace/plans?workspace_id=w1&billing=success",
    );
    expect(deepLinkPath(link("/workspaces/w1/records/company/r1?view=board#activity"), clientUrl)).toBe(
      "/workspaces/w1/records/company/r1?view=board#activity",
    );
    expect(deepLinkPath(link("/workspaces/w1/files/f1#page=2"), clientUrl)).toBe("/workspaces/w1/files/f1#page=2");
    expect(deepLinkPath(link("/"), clientUrl)).toBe("/");
    expect(deepLinkPath("recordbase://open", clientUrl)).toBe("/");
    // Not percent-encoded: the rest of the link is still the path.
    expect(deepLinkPath("recordbase://open?path=/workspaces/w1/calendar", clientUrl)).toBe("/workspaces/w1/calendar");
  });
  it("drops dot segments inside the client", () => {
    expect(deepLinkPath(link("/workspaces/./w1/../w2"), clientUrl)).toBe("/workspaces/w2");
  });
  it("rejects other schemes, actions and sites", () => {
    expect(deepLinkPath("https://open?path=/", clientUrl)).toBeNull();
    expect(deepLinkPath("recordbase://delete?path=/", clientUrl)).toBeNull();
    expect(deepLinkPath(link("//evil.example"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("//evil.example/x"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("/\\evil.example"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("\\\\evil.example/x"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("https://evil.example"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("https://evil.example/x"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("javascript:alert(1)"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("workspaces/w1"), clientUrl)).toBeNull();
  });
  it("rejects paths that turn into another host once dot segments are dropped", () => {
    expect(deepLinkPath(link("/.//evil.example/x"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("/..//evil.example/x"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("/%2e//evil.example/x"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("/x/..//evil.example/x"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("/.\\/evil.example/x"), clientUrl)).toBeNull();
    // Tabs and newlines are removed before a URL is parsed.
    expect(deepLinkPath(link("/\t/evil.example/x"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("/\n/evil.example/x"), clientUrl)).toBeNull();
    // Not percent-encoded in the link either.
    expect(deepLinkPath("recordbase://open?path=/.//evil.example/x", clientUrl)).toBeNull();
  });
  it("rejects sign-in routes", () => {
    expect(deepLinkPath(link("/auth/callback?code=c&state=s"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("/login"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("/signin/authorize?client_id=recordbase-client"), clientUrl)).toBeNull();
    expect(deepLinkPath(link("/x/../Auth/callback?code=c"), clientUrl)).toBeNull();
  });
  it("only returns paths that resolve to the client", () => {
    const paths = [
      "/onboarding/workspace/plans?workspace_id=w1&billing=success",
      "/workspaces/w1/records/company/r1?view=board#activity",
      "/a//b",
      "/%2F%2Fevil.example",
      "/%5Cevil.example",
      "/?next=//evil.example",
      "/#//evil.example",
    ];
    for (const path of paths) {
      const result = deepLinkPath(link(path), clientUrl);
      expect(result, path).not.toBeNull();
      expect(new URL(result as string, clientUrl).origin, path).toBe(clientUrl);
    }
  });
});
