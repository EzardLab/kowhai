import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Page } from "@playwright/test";
import type { KowhaiBridge } from "../src/shared/bridge";
import { startCloudServer, type CloudServer } from "./local-cloud";
import { wideWindow } from "./wide-window";

declare global {
  var kowhai: KowhaiBridge;
}

interface Profile {
  readonly app: ElectronApplication;
  readonly window: Page;
}

let cloud: CloudServer;

test.beforeAll(async () => {
  cloud = await startCloudServer(test.info().project.testDir);
});

test.afterAll(async () => {
  await cloud.stop();
});

function cloudEnv(token: string): Record<string, string> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[0] !== "KOWHAI_SYNC_FOLDER"),
  );
  return { ...env, KOWHAI_SYNC_URL: cloud.baseUrl, KOWHAI_SYNC_TOKEN: token, KOWHAI_SYNC_LIBRARY: `e2e-${String(Date.now())}` };
}

async function launch(userDataDir: string, env: Record<string, string>): Promise<Profile> {
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`], env });
  const window = await app.firstWindow();
  await wideWindow(app, window);
  await window.getByTestId("nav-sync").click();
  await expect(window.getByTestId("test-note")).toBeEnabled();
  return { app, window };
}

async function syncNow(window: Page): Promise<void> {
  await window.getByTestId("sync-now").click();
  await expect(window.getByTestId("sync-status")).toHaveAttribute("data-state", "ok");
}

test("two profiles share a note and a PDF through the Kowhai cloud", async () => {
  const env = cloudEnv(cloud.token);
  const dirA = mkdtempSync(join(tmpdir(), "kowhai-e2e-cloud-a-"));
  const dirB = mkdtempSync(join(tmpdir(), "kowhai-e2e-cloud-b-"));
  const fixture = join(test.info().project.testDir, "fixtures/sample-paper.pdf");
  const bytes = readFileSync(fixture);
  const name = `${createHash("sha256").update(bytes).digest("hex")}.pdf`;

  const a = await launch(dirA, env);
  await expect(a.window.getByTestId("sync-status")).toHaveAttribute("data-mode", "cloud");
  await expect(a.window.getByTestId("sync-remote")).toHaveText("同步到 Kowhai 雲端（開發測試用）");
  await expect(a.window.getByTestId("google-account")).toHaveCount(0);
  await a.window.getByTestId("open-pdf").setInputFiles(fixture);
  await expect(a.window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  await a.window.getByTestId("nav-sync").click();
  await a.window.getByTestId("test-note").fill("typed on A");
  await expect.poll(() => a.window.evaluate(() => globalThis.kowhai.library.getNote())).toBe("typed on A");
  await syncNow(a.window);
  await a.app.close();

  const b = await launch(dirB, env);
  await syncNow(b.window);
  await expect(b.window.getByTestId("test-note")).toHaveValue("typed on A");
  await expect.poll(() => existsSync(join(dirB, "papers", name))).toBe(true);
  expect(readFileSync(join(dirB, "papers", name)).equals(bytes)).toBe(true);
  await b.window.screenshot({ path: test.info().outputPath("sync-cloud.png") });

  await b.window.getByTestId("nav-library").click();
  await b.window.getByTestId("library-rows").getByRole("button", { name: /sample-paper/u }).click();
  await b.window.getByTestId("paper-read").click();
  await expect(b.window.getByTestId("open-pdf-name")).toHaveText("sample-paper.pdf");
  await b.app.close();
});

test("a wrong token reads as a token problem, with no Google sign-in", async () => {
  const profile = await launch(mkdtempSync(join(tmpdir(), "kowhai-e2e-cloud-token-")), cloudEnv("not-the-local-cloud-token"));
  await profile.window.getByTestId("sync-now").click();
  const status = profile.window.getByTestId("sync-status");
  await expect(status).toHaveAttribute("data-state", "failed");
  await expect(status).toHaveAttribute("data-problem", "cloud-token");
  await expect(status).toHaveText("Kowhai 雲端不接受這個同步金鑰，請檢查 KOWHAI_SYNC_TOKEN");
  await expect(profile.window.getByTestId("app-sync-status")).toHaveText("金鑰無效");
  await expect(profile.window.getByTestId("google-account")).toHaveCount(0);
  await profile.app.close();
});
