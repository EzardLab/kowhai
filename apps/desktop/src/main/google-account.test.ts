import { addPaper, addToPaperCollection, createPaperCollection, removeFromPaperCollection } from "@kowhai/core";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { driveFileScope, driveFolderPage } from "@kowhai/sync";
import { FakeDrive } from "@kowhai/sync/testing";
import { describe, expect, it } from "vitest";
import { AccountBindingFile } from "./account-binding-file";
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

const ada = { permissionId: "perm-ada", emailAddress: "ada@example.com", displayName: "Ada" };
const bob = { permissionId: "perm-bob", emailAddress: "bob@example.com", displayName: "Bob" };

async function setup(
  options: { readonly client?: typeof client | undefined; readonly saved?: string; readonly dataDir?: string; readonly user?: typeof ada; readonly openUrl?: (url: string) => Promise<void> } = {},
) {
  const dataDir = options.dataDir ?? (await mkdtemp(join(tmpdir(), "kowhai-account-")));
  const drive = new FakeDrive({ user: options.user ?? ada });
  const server = oauthAndDrive(drive);
  const tokens = new GoogleTokenStore(dataDir, plainCipher);
  if (options.saved !== undefined) {
    await tokens.save(options.saved);
  }
  const host = await LibraryHost.open({ dataDir, mode: "off", store: undefined });
  const account = new GoogleAccount({
    client: "client" in options ? options.client : client,
    tokens,
    binding: new AccountBindingFile(dataDir),
    host,
    openUrl: options.openUrl ?? browserThatConsents,
    fetch: server.fetch,
  });
  return { drive, server, tokens, host, account, dataDir };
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
    expect(await account.signIn()).toEqual({ state: "signed-in", message: "", email: "ada@example.com" });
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
    addPaper(host.library, host.owner().id, { csl: { type: "article-journal", title: "On Drive", author: [{ family: "Shih" }], issued: { "date-parts": [[2024]] } }, sha256 });
    expect((await host.syncNow()).message).toContain("Paper files: 1 uploaded");
    expect(drive.paperFileCount()).toBe(1);
    expect(drive.paths()).toEqual([`Kowhai/_sync/device-${host.deviceId}.kowhai`, "Kowhai/papers/shih2024drive/shih2024drive.pdf"]);
    expect(host.status.message).toContain("Drive folders: 2 file(s) put in place");
    expect((await host.syncNow()).message).not.toContain("Drive folders");
  });

  it("shows the library's folders in Drive as folders of shortcuts", async () => {
    const { account, host, drive } = await setup({ saved: "refresh-saved" });
    await account.start();
    const sha256 = await host.savePaperFile(new TextEncoder().encode("%PDF-1.7\nin a folder\n"));
    const by = host.owner().id;
    const paper = addPaper(host.library, by, { csl: { type: "article-journal", title: "On Drive", author: [{ family: "Shih" }], issued: { "date-parts": [[2024]] } }, sha256 });
    const parent = createPaperCollection(host.library, by, "熱流");
    const child = createPaperCollection(host.library, by, "Striping", parent.ok ? parent.value.id : "");
    if (!paper.ok || !child.ok) {
      throw new Error("The library refused the paper or the folder");
    }
    addToPaperCollection(host.library, child.value.id, [paper.value.id]);
    await host.syncNow();
    expect(drive.shortcuts()).toEqual(["Kowhai/collections/熱流/Striping/shih2024drive.pdf -> Kowhai/papers/shih2024drive/shih2024drive.pdf"]);
    removeFromPaperCollection(host.library, child.value.id, [paper.value.id]);
    await host.syncNow();
    expect(drive.shortcuts()).toEqual([]);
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
    expect(await account.signOut()).toEqual({ state: "signed-out", message: "", email: "" });
    expect(server.revoked).toEqual(["refresh-saved"]);
    expect(await tokens.load()).toBeUndefined();
    expect(host.status.mode).toBe("off");
  });

  it("opens the Drive folder it syncs to, for the signed-in account", async () => {
    const opened: string[] = [];
    const openUrl = (url: string): Promise<void> => {
      opened.push(url);
      return Promise.resolve();
    };
    const { account, host, drive } = await setup({ saved: "refresh-saved", openUrl });
    await account.start();
    await account.ready();
    await host.syncNow();
    expect(await account.openDrive()).toEqual({ state: "signed-in", message: "", email: "ada@example.com" });
    expect(opened).toHaveLength(1);
    expect(opened[0]?.startsWith(driveFolderPage)).toBe(true);
    expect(new URL(opened[0] ?? "").searchParams.get("authuser")).toBe("ada@example.com");
    expect(drive.folderCount("Kowhai")).toBe(1);
    await account.signOut();
    expect((await account.openDrive()).state).toBe("signed-out");
    expect(opened).toHaveLength(1);
  });

  it("says why when the Drive folder cannot be reached, and opens nothing", async () => {
    const opened: string[] = [];
    const openUrl = (url: string): Promise<void> => {
      opened.push(url);
      return Promise.resolve();
    };
    const { account, drive } = await setup({ saved: "refresh-saved", openUrl });
    await account.start();
    await account.ready();
    drive.setOffline(true);
    const status = await account.openDrive();
    expect(status.state).toBe("signed-in");
    expect(status.message).toContain("could not open its Google Drive folder");
    expect(account.status.message).toBe("");
    expect(opened).toEqual([]);
  });

  it("signs out by itself when Google no longer accepts the sign-in", async () => {
    const { account, host, tokens, server } = await setup({ saved: "refresh-saved" });
    server.refreshAnswer = { status: 400, body: { error: "invalid_grant" } };
    await account.start();
    host.setNote("x");
    expect((await host.syncNow()).state).toBe("failed");
    expect(account.status.state).toBe("signed-out");
    await account.ready();
    expect(await tokens.load()).toBeUndefined();
    expect(host.status.mode).toBe("off");
  });

  it("ties the library to the first account that signs in and keeps it after signing out", async () => {
    const { account, dataDir } = await setup();
    await account.signIn();
    await account.signOut();
    expect(await new AccountBindingFile(dataDir).load()).toEqual({ id: "perm-ada", email: "ada@example.com", name: "Ada" });
  });

  it("refuses another account, forgets its sign-in and keeps sync off", async () => {
    const first = await setup();
    await first.account.signIn();
    await first.account.signOut();
    const { account, host, tokens, server } = await setup({ dataDir: first.dataDir, user: bob });
    const status = await account.signIn();
    expect(status.state).toBe("signed-out");
    expect(status.email).toBe("");
    expect(status.message).toContain("ada@example.com");
    expect(await tokens.load()).toBeUndefined();
    expect(server.revoked).toEqual(["refresh-new"]);
    expect(host.status.mode).toBe("off");
  });

  it("accepts the bound account again", async () => {
    const first = await setup();
    await first.account.signIn();
    await first.account.signOut();
    const { account, host } = await setup({ dataDir: first.dataDir });
    expect((await account.signIn()).state).toBe("signed-in");
    host.setNote("x");
    expect((await host.syncNow()).state).toBe("ok");
  });

  it("does not keep a sign-in whose account cannot be read", async () => {
    const { account, tokens, drive, host } = await setup();
    drive.failNext(1, 403, "forbidden");
    const status = await account.signIn();
    expect(status.state).toBe("signed-out");
    expect(status.message).not.toBe("");
    expect(await tokens.load()).toBeUndefined();
    expect(host.status.mode).toBe("off");
  });

  it("binds a library that was signed in before binding existed, and shows the account", async () => {
    const { account, dataDir } = await setup({ saved: "refresh-saved" });
    expect((await account.start()).state).toBe("signed-in");
    await account.ready();
    expect(account.status.email).toBe("ada@example.com");
    expect((await new AccountBindingFile(dataDir).load())?.id).toBe("perm-ada");
  });
});
