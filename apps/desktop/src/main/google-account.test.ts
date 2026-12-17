import { addPaper } from "@kowhai/core";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { driveFileScope } from "@kowhai/sync";
import { FakeDrive } from "@kowhai/sync/testing";
import { describe, expect, it } from "vitest";
import { GoogleAccount } from "./google-account";
import { GoogleTokenStore, type SecretCipher } from "./google-token-store";
import { LibraryHost } from "./library-host";

const client = { clientId: "123-abc.apps.googleusercontent.com", clientSecret: "test-secret-value" };

const plainCipher: SecretCipher = {
  available: () => Promise.resolve(true),
  encrypt: (plain) => Promise.resolve(Buffer.from(plain)),
  decrypt: (sealed) => Promise.resolve({ value: sealed.toString("utf8"), shouldReEncrypt: false }),
};

interface OAuthServer {
  readonly fetch: typeof globalThis.fetch;
  readonly revoked: string[];
  refreshAnswer: { readonly status: number; readonly body: unknown };
}

function oauthAndDrive(drive: FakeDrive): OAuthServer {
  const server: OAuthServer = {
    revoked: [],
    refreshAnswer: { status: 200, body: { access_token: drive.validToken, expires_in: 3600, token_type: "Bearer" } },
    fetch: async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const form = new URLSearchParams(typeof init?.body === "string" ? init.body : "");
      if (url === "https://oauth2.googleapis.com/revoke") {
        server.revoked.push(form.get("token") ?? "");
        return new Response("{}", { status: 200 });
      }
      if (url === "https://oauth2.googleapis.com/token") {
        if (form.get("grant_type") === "refresh_token") {
          return new Response(JSON.stringify(server.refreshAnswer.body), { status: server.refreshAnswer.status });
        }
        return new Response(
          JSON.stringify({ access_token: drive.validToken, expires_in: 3600, refresh_token: "refresh-new", scope: driveFileScope, token_type: "Bearer" }),
          { status: 200 },
        );
      }
      return drive.fetch(input, init);
    },
  };
  return server;
}

async function browserThatConsents(raw: string): Promise<void> {
  const url = new URL(raw);
  const redirect = new URL(url.searchParams.get("redirect_uri") ?? "");
  redirect.searchParams.set("state", url.searchParams.get("state") ?? "");
  redirect.searchParams.set("code", "code-1");
  await (await fetch(redirect)).text();
}

async function setup(options: { readonly client?: typeof client | undefined; readonly saved?: string } = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), "kowhai-account-"));
  const drive = new FakeDrive();
  const server = oauthAndDrive(drive);
  const tokens = new GoogleTokenStore(dataDir, plainCipher);
  if (options.saved !== undefined) {
    await tokens.save(options.saved);
  }
  const host = await LibraryHost.open({ dataDir, mode: "off", store: undefined });
  const account = new GoogleAccount({
    client: "client" in options ? options.client : client,
    tokens,
    host,
    openUrl: browserThatConsents,
    fetch: server.fetch,
  });
  return { drive, server, tokens, host, account };
}

describe("GoogleAccount", () => {
  it("is unavailable without a client", async () => {
    const { account, host } = await setup({ client: undefined });
    expect((await account.start()).state).toBe("unavailable");
    expect((await account.signIn()).state).toBe("unavailable");
    expect(host.status.mode).toBe("off");
  });

  it("signs in, keeps the refresh token and syncs through Drive", async () => {
    const { account, host, tokens, drive } = await setup();
    expect((await account.start()).state).toBe("signed-out");
    expect(await account.signIn()).toEqual({ state: "signed-in", message: "" });
    expect(await tokens.load()).toBe("refresh-new");
    host.setNote("hello drive");
    expect((await host.syncNow()).state).toBe("ok");
    expect(host.status.mode).toBe("drive");
    expect(drive.fileNames()).toContain(`device-${host.deviceId}.kowhai`);
    expect(drive.folderCount("Kowhai")).toBe(1);
  });

  it("syncs paper files through the same Drive after sign-in", async () => {
    const { account, host, drive } = await setup({ saved: "refresh-saved" });
    await account.start();
    const sha256 = await host.savePaperFile(new TextEncoder().encode("%PDF-1.7\nsigned in\n"));
    addPaper(host.library, host.owner().id, { csl: { type: "article-journal", title: "On Drive" }, sha256 });
    expect((await host.syncNow()).message).toContain("Paper files: 1 uploaded");
    expect(drive.fileNames()).toContain(`${sha256}.pdf`);
    expect(drive.paperFileCount()).toBe(1);
  });

  it("starts signed in from a saved token", async () => {
    const { account, host } = await setup({ saved: "refresh-saved" });
    expect((await account.start()).state).toBe("signed-in");
    host.setNote("x");
    expect((await host.syncNow()).state).toBe("ok");
  });

  it("signs out: revokes, forgets the token and turns sync off", async () => {
    const { account, host, tokens, server } = await setup({ saved: "refresh-saved" });
    await account.start();
    expect(await account.signOut()).toEqual({ state: "signed-out", message: "" });
    expect(server.revoked).toEqual(["refresh-saved"]);
    expect(await tokens.load()).toBeUndefined();
    expect(host.status.mode).toBe("off");
  });

  it("signs out by itself when Google no longer accepts the sign-in", async () => {
    const { account, host, tokens, server } = await setup({ saved: "refresh-saved" });
    server.refreshAnswer = { status: 400, body: { error: "invalid_grant" } };
    await account.start();
    host.setNote("x");
    expect((await host.syncNow()).state).toBe("failed");
    expect(account.status.state).toBe("signed-out");
    expect(await tokens.load()).toBeUndefined();
    expect(host.status.mode).toBe("off");
  });
});
