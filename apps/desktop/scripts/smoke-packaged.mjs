import { execFileSync } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";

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

const app = await electron.launch({ executablePath, timeout: windowTimeoutMs });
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
}
