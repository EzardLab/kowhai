import { execFile, spawn } from "node:child_process";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import electronBinary from "electron";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const cliDir = resolve(appDir, "../../tools/library-cli");

function libraryCli(args) {
  return new Promise((done) => {
    execFile(process.execPath, ["--import", "tsx", join(cliDir, "src/index.ts"), ...args], { cwd: cliDir }, (error, stdout, stderr) => {
      done({ code: error === null ? 0 : (error.code ?? 1), stdout, stderr });
    });
  });
}

function ask(path, request) {
  return new Promise((done, fail) => {
    const socket = connect(path);
    let buffer = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => {
      buffer += chunk;
      const end = buffer.indexOf("\n");
      if (end >= 0) {
        socket.destroy();
        done(JSON.parse(buffer.slice(0, end)));
      }
    });
    socket.on("error", fail);
    socket.write(`${JSON.stringify(request)}\n`);
  });
}

async function gone(path) {
  return stat(path).then(
    () => false,
    () => true,
  );
}

export async function agentSocketFeature({ evidence }) {
  const profile = await mkdtemp(join(tmpdir(), "kowhai-verify-agent-socket-"));
  const env = { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" };
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${profile}`], cwd: appDir, env });
  try {
    const window = await app.firstWindow();
    await window.getByTestId("app-root").waitFor({ state: "visible" });
    const pid = await app.evaluate(() => process.pid);
    const info = JSON.parse(await readFile(join(profile, "agent-socket.json"), "utf8"));
    const lockPid = (await readFile(join(profile, "library.lock"), "utf8")).trim();
    const listed = await ask(info.path, { id: "1", token: info.token, call: "library:list-papers" });
    const titles = (listed.value?.papers ?? []).map((paper) => paper.csl?.title);
    const refused = await ask(info.path, { id: "2", token: "0".repeat(64), call: "library:list-papers" });
    const unknown = await ask(info.path, { id: "3", token: info.token, call: "library:delete-everything" });
    const folder = await window.evaluate(() => globalThis.kowhai.library.changeCollection({ kind: "create", name: "Verify folder" }));
    const paperId = listed.value?.papers?.[0]?.id;
    const proposed = await ask(info.path, {
      id: "5",
      token: info.token,
      call: "classify:propose",
      input: { suggestions: [{ paperId, folderId: folder.id, reason: "verify run" }] },
    });
    const pending = await ask(info.path, { id: "6", token: info.token, call: "classify:pending" });
    const suggestionId = pending.value?.[0]?.id;
    const cliPending = await libraryCli(["classify", "pending", "--json", "--data-dir", profile]);
    const cliFolders = await libraryCli(["folders", "list", "--data-dir", profile]);
    const selfAccept = await ask(info.path, { id: "7", token: info.token, call: "classify:accept", input: suggestionId });
    const accepted = await window.evaluate((id) => globalThis.kowhai.classify.accept(id), suggestionId);
    const filed = (await window.evaluate(() => globalThis.kowhai.library.listPapers())).collections.find((found) => found.id === folder.id)?.paperIds ?? [];
    const second = spawn(String(electronBinary), [appDir, "--no-sandbox", `--user-data-dir=${profile}`], { stdio: "ignore", cwd: appDir });
    const secondExit = await new Promise((done) => {
      second.on("exit", (code) => done(code));
    });
    const stillServing = await ask(info.path, { id: "4", token: info.token, call: "library:list-papers" });
    const screenshot = await evidence.screenshot(window, "agent-socket-app.png");
    await app.close();
    const cleared = (await gone(join(profile, "agent-socket.json"))) && (await gone(join(profile, "library.lock")));
    return {
      checks: [
        { name: "the open app writes agent-socket.json with its own pid and holds library.lock", pass: info.pid === pid && lockPid === String(pid), actual: { pid, info: info.pid, lockPid } },
        { name: "a request with the token lists the library's papers", pass: listed.ok === true && titles.length === 2, actual: titles },
        { name: "a request with a wrong token is refused as unauthorized", pass: refused.error?.code === "unauthorized", actual: refused.error },
        { name: "a call the app does not offer is refused as unknown-call", pass: unknown.error?.code === "unknown-call", actual: unknown.error },
        {
          name: "an agent's proposal through classify:propose shows in classify:pending with its folder path",
          pass: proposed.value?.ok === true && pending.value?.length === 1 && pending.value[0]?.target?.folderPath === "Verify folder",
          actual: { proposed: proposed.value, pending: pending.value },
        },
        {
          name: "library-cli classify pending and folders list read the open app",
          pass: cliPending.code === 0 && cliPending.stdout.includes("verify run") && cliFolders.code === 0 && cliFolders.stdout.includes("Verify folder"),
          actual: { pending: cliPending, folders: cliFolders },
        },
        { name: "the socket refuses classify:accept, so an agent cannot accept its own suggestion", pass: selfAccept.error?.code === "unknown-call", actual: selfAccept.error },
        { name: "accepting in the app puts the paper in the folder", pass: accepted.ok === true && filed.length === 1 && filed[0] === paperId, actual: { accepted, filed } },
        { name: "a second app on the same library exits and the first keeps serving", pass: secondExit === 0 && stillServing.ok === true, actual: { secondExit, stillServing: stillServing.ok } },
        { name: "closing the app removes agent-socket.json and library.lock", pass: cleared, actual: cleared },
      ],
      screenshots: [screenshot],
    };
  } finally {
    await app.close().catch(() => app.process().kill());
  }
}
