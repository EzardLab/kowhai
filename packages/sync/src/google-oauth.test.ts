import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { driveFileScope } from "./google-drive-store";
import {
  GoogleSignInError,
  GoogleTokenSource,
  googleAuthorizeUrl,
  googleRevokeUrl,
  googleTokenUrl,
  revokeGoogleToken,
  signInWithGoogle,
} from "./google-oauth";

const client = { clientId: "123-abc.apps.googleusercontent.com", clientSecret: "test-secret-value" };

interface Call {
  readonly url: string;
  readonly form: URLSearchParams;
}

function fakeTokenEndpoint(answers: readonly { readonly status: number; readonly body: unknown }[]) {
  const calls: Call[] = [];
  const fetchFn: typeof globalThis.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push({ url, form: new URLSearchParams(typeof init?.body === "string" ? init.body : "") });
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)];
    if (answer === undefined) {
      return Promise.reject(new Error("No answer configured"));
    }
    return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status }));
  };
  return { calls, fetchFn };
}

function consent(reply: (authorizeUrl: URL) => Record<string, string>) {
  const opened: URL[] = [];
  const openUrl = async (raw: string): Promise<void> => {
    const url = new URL(raw);
    opened.push(url);
    const redirect = new URL(url.searchParams.get("redirect_uri") ?? "");
    for (const [key, value] of Object.entries(reply(url))) {
      redirect.searchParams.set(key, value);
    }
    const page = await fetch(redirect);
    await page.text();
  };
  return { opened, openUrl };
}

const goodTokens = { access_token: "access-1", expires_in: 3600, refresh_token: "refresh-1", scope: driveFileScope, token_type: "Bearer" };

describe("signInWithGoogle", () => {
  it("asks only for drive.file with PKCE and exchanges the code on the loopback address", async () => {
    const endpoint = fakeTokenEndpoint([{ status: 200, body: goodTokens }]);
    const browser = consent((url) => ({ code: "the-code", state: url.searchParams.get("state") ?? "" }));
    const tokens = await signInWithGoogle({ client, openUrl: browser.openUrl, fetch: endpoint.fetchFn, now: () => 1_000 });

    expect(tokens).toEqual({ accessToken: "access-1", expiresAt: 1_000 + 3_600_000, refreshToken: "refresh-1" });
    const authorize = browser.opened[0];
    expect(`${authorize?.origin ?? ""}${authorize?.pathname ?? ""}`).toBe(googleAuthorizeUrl);
    expect(authorize?.searchParams.get("scope")).toBe(driveFileScope);
    expect(authorize?.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorize?.searchParams.get("redirect_uri")).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(authorize?.searchParams.get("client_id")).toBe(client.clientId);
    const exchange = endpoint.calls[0];
    expect(exchange?.url).toBe(googleTokenUrl);
    expect(exchange?.form.get("grant_type")).toBe("authorization_code");
    expect(exchange?.form.get("code")).toBe("the-code");
    expect(exchange?.form.get("redirect_uri")).toBe(authorize?.searchParams.get("redirect_uri"));
    const verifier = exchange?.form.get("code_verifier") ?? "";
    expect(createHash("sha256").update(verifier).digest("base64url")).toBe(authorize?.searchParams.get("code_challenge"));
  });

  it("ignores a callback with the wrong state and waits for the right one", async () => {
    const endpoint = fakeTokenEndpoint([{ status: 200, body: goodTokens }]);
    const openUrl = async (raw: string): Promise<void> => {
      const url = new URL(raw);
      const redirect = new URL(url.searchParams.get("redirect_uri") ?? "");
      const wrong = new URL(redirect);
      wrong.searchParams.set("state", "someone-else");
      wrong.searchParams.set("code", "stolen");
      expect((await fetch(wrong)).status).toBe(404);
      redirect.searchParams.set("state", url.searchParams.get("state") ?? "");
      redirect.searchParams.set("code", "right");
      await (await fetch(redirect)).text();
    };
    await signInWithGoogle({ client, openUrl, fetch: endpoint.fetchFn });
    expect(endpoint.calls[0]?.form.get("code")).toBe("right");
  });

  it("reports a refusal on the consent screen", async () => {
    const endpoint = fakeTokenEndpoint([]);
    const browser = consent((url) => ({ error: "access_denied", state: url.searchParams.get("state") ?? "" }));
    await expect(signInWithGoogle({ client, openUrl: browser.openUrl, fetch: endpoint.fetchFn })).rejects.toMatchObject({ reason: "denied" });
    expect(endpoint.calls).toHaveLength(0);
  });

  it("times out when nobody comes back", async () => {
    const promise = signInWithGoogle({ client, openUrl: () => Promise.resolve(), timeoutMs: 50 });
    await expect(promise).rejects.toMatchObject({ reason: "timed-out" });
  });

  it("can be cancelled", async () => {
    const controller = new AbortController();
    const promise = signInWithGoogle({
      client,
      signal: controller.signal,
      openUrl: () => {
        controller.abort();
        return Promise.resolve();
      },
    });
    await expect(promise).rejects.toMatchObject({ reason: "cancelled" });
  });

  it("stops when the browser cannot be opened", async () => {
    const promise = signInWithGoogle({
      client,
      openUrl: () => Promise.reject(new Error("no browser")),
    });
    await expect(promise).rejects.toThrow("no browser");
  });

  it("refuses and revokes a grant with more than drive.file", async () => {
    const endpoint = fakeTokenEndpoint([
      { status: 200, body: { ...goodTokens, scope: `${driveFileScope} https://www.googleapis.com/auth/drive` } },
      { status: 200, body: {} },
    ]);
    const browser = consent((url) => ({ code: "c", state: url.searchParams.get("state") ?? "" }));
    await expect(signInWithGoogle({ client, openUrl: browser.openUrl, fetch: endpoint.fetchFn })).rejects.toMatchObject({ reason: "wrong-scope" });
    expect(endpoint.calls[1]?.url).toBe(googleRevokeUrl);
    expect(endpoint.calls[1]?.form.get("token")).toBe("refresh-1");
  });

  it("refuses a grant without drive.file", async () => {
    const endpoint = fakeTokenEndpoint([{ status: 200, body: { ...goodTokens, scope: "openid" } }, { status: 200, body: {} }]);
    const browser = consent((url) => ({ code: "c", state: url.searchParams.get("state") ?? "" }));
    await expect(signInWithGoogle({ client, openUrl: browser.openUrl, fetch: endpoint.fetchFn })).rejects.toMatchObject({ reason: "wrong-scope" });
  });

  it("reports a failed exchange without echoing the body", async () => {
    const endpoint = fakeTokenEndpoint([{ status: 400, body: { error: "invalid_client", error_description: "secret text" } }]);
    const browser = consent((url) => ({ code: "c", state: url.searchParams.get("state") ?? "" }));
    const error: unknown = await signInWithGoogle({ client, openUrl: browser.openUrl, fetch: endpoint.fetchFn }).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(GoogleSignInError);
    expect(String(error)).toContain("invalid_client");
    expect(String(error)).not.toContain("secret text");
  });

  it("needs a refresh token", async () => {
    const endpoint = fakeTokenEndpoint([{ status: 200, body: { ...goodTokens, refresh_token: undefined } }]);
    const browser = consent((url) => ({ code: "c", state: url.searchParams.get("state") ?? "" }));
    await expect(signInWithGoogle({ client, openUrl: browser.openUrl, fetch: endpoint.fetchFn })).rejects.toMatchObject({ reason: "no-refresh-token" });
  });
});

describe("GoogleTokenSource", () => {
  it("reuses a fresh token and refreshes near expiry", async () => {
    let time = 0;
    const endpoint = fakeTokenEndpoint([{ status: 200, body: { access_token: "access-2", expires_in: 3600, token_type: "Bearer" } }]);
    const source = new GoogleTokenSource(
      { client, refreshToken: "refresh-1", fetch: endpoint.fetchFn, now: () => time },
      { accessToken: "access-1", expiresAt: 3_600_000 },
    );
    expect(await source.getAccessToken({ forceRefresh: false })).toBe("access-1");
    expect(endpoint.calls).toHaveLength(0);
    time = 3_600_000 - 30_000;
    expect(await source.getAccessToken({ forceRefresh: false })).toBe("access-2");
    expect(endpoint.calls[0]?.form.get("grant_type")).toBe("refresh_token");
    expect(endpoint.calls[0]?.form.get("refresh_token")).toBe("refresh-1");
  });

  it("refreshes once for overlapping callers and on demand", async () => {
    const endpoint = fakeTokenEndpoint([{ status: 200, body: { access_token: "fresh", expires_in: 3600, token_type: "Bearer" } }]);
    const source = new GoogleTokenSource({ client, refreshToken: "r", fetch: endpoint.fetchFn });
    const both = await Promise.all([source.getAccessToken({ forceRefresh: false }), source.getAccessToken({ forceRefresh: false })]);
    expect(both).toEqual(["fresh", "fresh"]);
    expect(endpoint.calls).toHaveLength(1);
    await source.getAccessToken({ forceRefresh: true });
    expect(endpoint.calls).toHaveLength(2);
  });

  it("says the sign-in was revoked on invalid_grant", async () => {
    const endpoint = fakeTokenEndpoint([{ status: 400, body: { error: "invalid_grant" } }]);
    const source = new GoogleTokenSource({ client, refreshToken: "r", fetch: endpoint.fetchFn });
    await expect(source.getAccessToken({ forceRefresh: false })).rejects.toMatchObject({ reason: "revoked" });
  });
});

describe("revokeGoogleToken", () => {
  it("treats an already invalid token as revoked", async () => {
    const endpoint = fakeTokenEndpoint([{ status: 400, body: { error: "invalid_token" } }]);
    await expect(revokeGoogleToken("t", { fetch: endpoint.fetchFn })).resolves.toBeUndefined();
  });

  it("fails on other errors", async () => {
    const endpoint = fakeTokenEndpoint([{ status: 503, body: {} }]);
    await expect(revokeGoogleToken("t", { fetch: endpoint.fetchFn })).rejects.toThrow("503");
  });
});
