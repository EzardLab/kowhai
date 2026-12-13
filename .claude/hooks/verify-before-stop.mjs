import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const appCode = /^(apps\/desktop\/src|packages\/[^/]+\/src)\//;
const projectDir = process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd();

function readInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return {};
  }
}

function git(...args) {
  try {
    return execFileSync("git", args, { cwd: projectDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return "";
  }
}

function changedAppFiles() {
  const names = new Set();
  for (const line of git("status", "--porcelain", "--untracked-files=all").split("\n")) {
    const name = line.slice(3).split(" -> ").pop();
    if (name) {
      names.add(name);
    }
  }
  const base = git("merge-base", "HEAD", "origin/main").trim();
  if (base) {
    for (const name of git("diff", "--name-only", base, "HEAD").split("\n")) {
      if (name) {
        names.add(name);
      }
    }
  }
  return [...names].filter((name) => appCode.test(name));
}

function newestChange(files) {
  let newest = 0;
  for (const file of files) {
    try {
      newest = Math.max(newest, statSync(join(projectDir, file)).mtimeMs);
    } catch {
      newest = Math.max(newest, Date.now());
    }
  }
  return newest;
}

function latestPassingReport() {
  const root = join(projectDir, "verify-artifacts");
  if (!existsSync(root)) {
    return 0;
  }
  const entries = readdirSync(root);
  let latest = 0;
  for (const entry of entries) {
    const path = join(root, entry, "report.json");
    try {
      const report = JSON.parse(readFileSync(path, "utf8"));
      if (report.passed === true && Array.isArray(report.features) && report.features.length > 0) {
        latest = Math.max(latest, statSync(path).mtimeMs);
      }
    } catch {
      continue;
    }
  }
  return latest;
}

const input = readInput();
if (input.stop_hook_active === true) {
  process.exit(0);
}
const files = changedAppFiles();
if (files.length === 0) {
  process.exit(0);
}
if (latestPassingReport() >= newestChange(files)) {
  process.exit(0);
}
process.stderr.write(
  [
    `App code changed (${files.slice(0, 5).join(", ")}${files.length > 5 ? ", ..." : ""}) after the last passing verify run.`,
    "Before you finish, follow the verify-library skill: `pnpm build && pnpm verify` (Linux without a display: `xvfb-run -a pnpm verify`) and report the result with the evidence path.",
    "If it cannot run here, say so and why instead of claiming the change works.",
  ].join("\n") + "\n",
);
process.exit(2);
