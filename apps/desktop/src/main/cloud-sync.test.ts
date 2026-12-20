import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPaper } from "@kowhai/core";
import { sha256Of } from "@kowhai/sync";
import { startLocalCloud, type CloudLimits, type LocalCloud } from "@kowhai/sync-worker/testing";
import { afterEach, describe, expect, it } from "vitest";
import { LibraryHost } from "./library-host";
import { syncChoiceOf, syncStoresFor } from "./sync-remote";

const clouds: LocalCloud[] = [];
const hosts: LibraryHost[] = [];

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((host) => host.close()));
  await Promise.all(clouds.splice(0).map((cloud) => cloud.dispose()));
});

async function cloudFor(limits: CloudLimits = {}): Promise<LocalCloud> {
  const cloud = await startLocalCloud(limits);
  clouds.push(cloud);
  return cloud;
}

async function profile(label: string, env: Readonly<Record<string, string>>): Promise<LibraryHost> {
  const chosen = syncChoiceOf(env);
  if (!chosen.ok) {
    throw new Error(chosen.message);
  }
  const stores = syncStoresFor(chosen.choice);
  const host = await LibraryHost.open({
    dataDir: await mkdtemp(join(tmpdir(), `kowhai-cloud-${label}-`)),
    mode: stores?.mode ?? "folder",
    store: stores?.store,
    ...(stores === undefined ? {} : { paperStore: stores.paperStore }),
    saveDelayMs: 5,
    autoSync: false,
  });
  hosts.push(host);
  return host;
}

function cloudEnv(cloud: LocalCloud, token = cloud.token): Record<string, string> {
  return { KOWHAI_SYNC_URL: cloud.baseUrl, KOWHAI_SYNC_TOKEN: token, KOWHAI_SYNC_LIBRARY: "two-profiles" };
}

describe("syncing two profiles through the Kowhai cloud", () => {
  const pdf = new TextEncoder().encode("%PDF-1.7\nkowhai cloud paper\n");

  it("brings a note and a PDF from one profile to the other", async () => {
    const cloud = await cloudFor();
    const a = await profile("a", cloudEnv(cloud));
    const b = await profile("b", cloudEnv(cloud));
    a.setNote("typed on A");
    const sha256 = await a.savePaperFile(pdf);
    addPaper(a.library, a.owner().id, { csl: { type: "article-journal", title: "Through the cloud" }, sha256 });

    const pushed = await a.syncNow();
    expect(pushed).toMatchObject({ mode: "cloud", state: "ok", problem: null, papers: { uploaded: 1, problem: null } });

    const pulled = await b.syncNow();
    expect(pulled).toMatchObject({ mode: "cloud", state: "ok", papers: { downloaded: 1, problem: null } });
    expect(b.note).toBe("typed on A");
    expect(await b.readPaperFile(sha256)).toEqual(pdf);
    expect(sha256).toBe(sha256Of(pdf));
    expect(cloud.requests.length).toBeGreaterThan(0);
  }, 60_000);

  it("says a refused token is a token problem, not a Google sign-in", async () => {
    const cloud = await cloudFor();
    const host = await profile("wrong-token", cloudEnv(cloud, "not-the-cloud-token-at-all"));
    host.setNote("never leaves");
    const status = await host.syncNow();
    expect(status).toMatchObject({ mode: "cloud", state: "failed", problem: "cloud-token" });
    expect(status.message).toContain("401");
    expect(status.message).not.toContain("not-the-cloud-token-at-all");
  }, 60_000);

  it("says the cloud is full when it answers 507", async () => {
    const cloud = await cloudFor({ maxStoredBytes: 1 });
    const host = await profile("full", cloudEnv(cloud));
    host.setNote("does not fit");
    const status = await host.syncNow();
    expect(status).toMatchObject({ mode: "cloud", state: "failed", problem: "cloud-full" });
    expect(status.message).toContain("507");
  }, 60_000);
});
