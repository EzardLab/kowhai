import { mkdir, mkdtemp, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { _electron as electron } from "@playwright/test";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(appDir, "../..");

const features = {
  "open-app": async ({ app, window, evidence }) => {
    const visible = await waitFor(() =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((each) => each.isVisible())),
    );
    const root = window.getByTestId("app-root");
    await root.waitFor({ state: "visible", timeout: 15_000 });
    const title = await window.title();
    const platformText = await window.getByTestId("platform").textContent();
    const expectedVersion = await app.evaluate(({ app: electronApp }) => electronApp.getVersion());
    const versionText = await window.getByTestId("app-version").textContent({ timeout: 5_000 }).catch(() => null);
    const screenshot = await evidence.screenshot(window, "open-app.png");
    return {
      checks: [
        { name: "a window is visible", pass: visible },
        { name: "app-root is visible", pass: await root.isVisible() },
        { name: "window title is Kowhai", pass: title === "Kowhai", actual: title },
        { name: "platform shows the current platform", pass: platformText === process.platform, actual: platformText },
        { name: "version matches the app version", pass: versionText === expectedVersion, actual: versionText },
      ],
      screenshots: [screenshot],
    };
  },
};

async function waitFor(probe, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe()) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

function stamp() {
  return new Date().toISOString().replaceAll(":", "-").replace(/\.\d+Z$/, "Z");
}

async function main() {
  const { values } = parseArgs({
    options: {
      feature: { type: "string", multiple: true },
      out: { type: "string" },
      doctor: { type: "boolean", default: false },
    },
  });
  const selected = values.feature ?? Object.keys(features);
  const unknown = selected.filter((name) => !(name in features));
  if (unknown.length > 0) {
    throw new Error(`Unknown feature: ${unknown.join(", ")}. Known: ${Object.keys(features).join(", ")}`);
  }

  const mainEntry = join(appDir, "out/main/index.js");
  if (!(await exists(mainEntry))) {
    throw new Error("No build found at apps/desktop/out. Run `pnpm build` first.");
  }
  if (process.platform === "linux" && !process.env["DISPLAY"] && !process.env["WAYLAND_DISPLAY"]) {
    throw new Error("No display on Linux. Run under `xvfb-run -a`.");
  }

  const outDir = values.out === undefined
    ? join(repoRoot, "verify-artifacts", stamp())
    : resolve(process.env["INIT_CWD"] ?? process.cwd(), values.out);
  await mkdir(outDir, { recursive: true });
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-verify-"));
  const evidence = {
    screenshot: async (window, name) => {
      const path = join(outDir, name);
      await window.screenshot({ path });
      return path;
    },
  };

  const report = { startedAt: new Date().toISOString(), platform: process.platform, outDir, doctor: {}, features: [], passed: false };
  let app;
  try {
    app = await electron.launch({ args: [appDir, `--user-data-dir=${userDataDir}`], cwd: appDir });
    const window = await app.firstWindow();
    report.doctor = {
      pid: app.process().pid,
      electron: await app.evaluate(() => process.versions.electron),
      userData: await app.evaluate(({ app: electronApp }) => electronApp.getPath("userData")),
      isolated: false,
    };
    report.doctor.isolated = (await realpath(report.doctor.userData)) === (await realpath(userDataDir));
    if (!values.doctor) {
      for (const name of selected) {
        try {
          const result = await features[name]({ app, window, evidence });
          report.features.push({ name, ...result, pass: result.checks.every((check) => check.pass) });
        } catch (error) {
          const screenshot = await evidence.screenshot(window, `${name}-failure.png`).catch(() => null);
          report.features.push({ name, pass: false, error: String(error), screenshots: screenshot ? [screenshot] : [] });
        }
      }
    }
    report.passed = report.doctor.isolated && report.features.every((feature) => feature.pass);
  } finally {
    if (app) {
      await app.close().catch(() => app.process().kill());
    }
    await rm(userDataDir, { recursive: true, force: true });
  }

  report.finishedAt = new Date().toISOString();
  await writeFile(join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  const lines = [
    `# Verify report: ${report.passed ? "PASS" : "FAIL"}`,
    "",
    `- Platform: ${report.platform}`,
    `- Electron: ${report.doctor.electron ?? "not started"}`,
    `- Isolated user data dir: ${report.doctor.isolated ? "yes" : "no"}`,
    "",
    ...report.features.flatMap((feature) => [
      `## ${feature.name}: ${feature.pass ? "PASS" : "FAIL"}`,
      ...(feature.checks ?? []).map((check) => `- [${check.pass ? "x" : " "}] ${check.name}${check.pass ? "" : ` (got ${JSON.stringify(check.actual)})`}`),
      ...(feature.error ? [`- Error: ${feature.error}`] : []),
      ...(feature.screenshots ?? []).map((path) => `- Screenshot: ${path}`),
      "",
    ]),
  ];
  await writeFile(join(outDir, "report.md"), `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
  console.log(`Evidence: ${outDir}`);
  process.exitCode = report.passed ? 0 : 1;
}

main().catch((error) => {
  console.error(String(error instanceof Error ? error.message : error));
  process.exitCode = 2;
});
