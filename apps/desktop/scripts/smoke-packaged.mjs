import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { fakeAgentEnv } from "../e2e/fixtures/fake-agent-shims.mjs";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const installersDir = join(desktopDir, "dist", "installers");
const screenshotDir = join(desktopDir, "dist", "smoke");
const windowTimeoutMs = 60_000;

function packagedExecutable() {
  if (process.platform === "linux") {
    return join(installersDir, "linux-unpacked", "kowhai");
  }
  if (process.platform === "win32") {
    return join(installersDir, "win-unpacked", "Kowhai.exe");
  }
  if (process.platform === "darwin") {
    return join(installersDir, "mac-universal", "Kowhai.app", "Contents", "MacOS", "Kowhai");
  }
  throw new Error(`No packaged build for ${process.platform}`);
}

function check(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
  console.log(`ok: ${message}`);
}

const executablePath = packagedExecutable();
await stat(executablePath);
console.log(`Launching ${executablePath}`);

const smokeFolder = await mkdtemp(join(tmpdir(), "kowhai-smoke-"));
const env = { ...process.env, ...fakeAgentEnv(smokeFolder, join(desktopDir, "e2e", "fixtures", "fake-agent-cli.mjs")) };
const app = await electron.launch({ executablePath, args: [`--user-data-dir=${join(smokeFolder, "profile")}`], env, timeout: windowTimeoutMs });
try {
  const window = await app.firstWindow({ timeout: windowTimeoutMs });
  await window.getByTestId("app-root").waitFor({ state: "visible", timeout: windowTimeoutMs });
  check(true, "the packaged app opens its window");

  const facts = await app.evaluate(({ app: electronApp, nativeImage }) => ({
    isPackaged: electronApp.isPackaged,
    version: electronApp.getVersion(),
    iconEmpty: nativeImage.createFromPath(`${electronApp.getAppPath()}/build/icon.png`).isEmpty(),
  }));
  check(facts.isPackaged, "Electron reports the app as packaged");
  if (process.platform === "darwin") {
    const archs = execFileSync("lipo", ["-archs", executablePath], { encoding: "utf8" }).trim().split(/\s+/);
    check(archs.includes("arm64") && archs.includes("x86_64"), `the Mac app runs on Apple silicon and Intel (${archs.join(", ")})`);
  }
  check(!facts.iconEmpty, "the kowhai icon is inside the package");

  const shownVersion = await window.getByTestId("app-version").textContent();
  check(shownVersion === facts.version, `the window shows version ${facts.version}`);

  await window.getByTestId("agent-panel-toggle").click();
  await window.getByTestId("agent-new-claude").click();
  await window.locator(".xterm-rows", { hasText: "claude ready" }).waitFor({ timeout: windowTimeoutMs });
  check(true, "an agent runs in the packaged app's terminal");
  await window.keyboard.type("run kowhai-library --help");
  await window.keyboard.press("Enter");
  await window.locator(".xterm-rows", { hasText: "status=0." }).waitFor({ timeout: windowTimeoutMs });
  check(true, "the agent can run kowhai-library from the package");

  const pdf = [...(await readFile(join(desktopDir, "e2e", "fixtures", "sample-paper.pdf")))];
  const report = await window.evaluate(
    (bytes) => window.kowhai.importer.pdf({ fileName: "sample-paper.pdf", bytes: new Uint8Array(bytes), orFileName: true }),
    pdf,
  );
  check(
    report.problems.length === 0 && report.added.length + report.repeated.length === 1,
    `the packaged app reads a PDF in its PDF worker process (${JSON.stringify(report.problems)})`,
  );

  const google = await window.evaluate(() => window.kowhai.google.status());
  if (process.env["KOWHAI_EXPECT_GOOGLE_SIGN_IN"] === "1") {
    check(google.state !== "unavailable", "the build carries a Google sign-in client");
  } else {
    console.log(`Google sign-in state: ${google.state} (not checked: no OAuth secrets in this build)`);
  }

  await mkdir(screenshotDir, { recursive: true });
  const screenshotPath = join(screenshotDir, `packaged-${process.platform}-${process.arch}.png`);
  await window.screenshot({ path: screenshotPath });
  console.log(`Saved ${screenshotPath}`);
} finally {
  await app.close();
  await rm(smokeFolder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
