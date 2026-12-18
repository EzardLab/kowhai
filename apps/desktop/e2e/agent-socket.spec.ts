import { execFile, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { readAgentReply, readAgentSocketInfo, type AgentReply } from "../src/main/boundaries/agent-socket-message";

const cliDir = resolve("../../tools/library-cli");

function libraryCli(args: readonly string[]): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  return new Promise((done) => {
    execFile(process.execPath, ["--import", "tsx", join(cliDir, "src/index.ts"), ...args], { cwd: cliDir }, (error, stdout, stderr) => {
      const code = error === null ? 0 : typeof error.code === "number" ? error.code : 1;
      done({ code, stdout, stderr });
    });
  });
}

function ask(path: string, request: Record<string, unknown>): Promise<AgentReply> {
  return new Promise((resolve, reject) => {
    const socket = connect(path);
    let buffer = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      const end = buffer.indexOf("\n");
      if (end >= 0) {
        socket.destroy();
        resolve(readAgentReply(buffer.slice(0, end)));
      }
    });
    socket.on("error", reject);
    socket.write(`${JSON.stringify(request)}\n`);
  });
}

test("an agent on this computer reaches the open library through the app's socket", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-agent-socket-e2e-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  const window = await app.firstWindow();
  await expect(window.getByTestId("app-root")).toBeVisible();
  const pid = await app.evaluate(() => process.pid);
  const electronPath = await app.evaluate(() => process.execPath);

  const info = readAgentSocketInfo(await readFile(join(userDataDir, "agent-socket.json"), "utf8"));
  expect(info.pid).toBe(pid);
  expect((await readFile(join(userDataDir, "library.lock"), "utf8")).trim()).toBe(String(pid));

  const listed = await ask(info.path, { id: "1", token: info.token, call: "library:list-papers" });
  expect(listed.ok).toBe(true);
  expect(listed.value).toMatchObject({ papers: [] });

  const refused = await ask(info.path, { id: "2", token: "0".repeat(64), call: "library:list-papers" });
  expect(refused.error?.code).toBe("unauthorized");

  const second = spawn(electronPath, [".", "--no-sandbox", `--user-data-dir=${userDataDir}`], { stdio: "ignore" });
  const exitCode = await new Promise<number | null>((resolve) => {
    second.on("exit", resolve);
  });
  expect(exitCode).toBe(0);
  expect(readAgentSocketInfo(await readFile(join(userDataDir, "agent-socket.json"), "utf8")).token).toBe(info.token);

  await app.close();
  await expect(stat(join(userDataDir, "agent-socket.json"))).rejects.toThrow();
  await expect(stat(join(userDataDir, "library.lock"))).rejects.toThrow();
});

test("an agent proposes folders through the socket, cannot accept them, and a member's accept in the app files the paper", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-agent-classify-e2e-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`], env: { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" } });
  const window = await app.firstWindow();
  await expect(window.getByTestId("app-root")).toBeVisible();
  const made = await window.evaluate(() => globalThis.kowhai.library.changeCollection({ kind: "create", name: "Transformers" }));
  if (!made.ok) {
    throw new Error(made.message);
  }
  const info = readAgentSocketInfo(await readFile(join(userDataDir, "agent-socket.json"), "utf8"));
  const listed = await ask(info.path, { id: "1", token: info.token, call: "library:list-papers" });
  const snapshot = listed.value;
  const paperId = typeof snapshot === "object" && snapshot !== null && "papers" in snapshot && Array.isArray(snapshot.papers) ? String(Reflect.get(snapshot.papers[0], "id")) : "";
  expect(paperId).not.toBe("");

  const proposed = await ask(info.path, {
    id: "2",
    token: info.token,
    call: "classify:propose",
    input: { suggestions: [{ paperId, folderId: made.id, reason: "The paper introduces the Transformer" }] },
  });
  expect(proposed.value).toMatchObject({ ok: true, proposed: [{ paperId }], skipped: [] });

  const pending = await ask(info.path, { id: "3", token: info.token, call: "classify:pending" });
  expect(pending.value).toMatchObject([{ paperId, target: { kind: "existing", folderId: made.id, folderPath: "Transformers" }, reason: "The paper introduces the Transformer" }]);
  const suggestionId = Array.isArray(pending.value) ? String(Reflect.get(pending.value[0], "id")) : "";

  const selfAccept = await ask(info.path, { id: "4", token: info.token, call: "classify:accept", input: suggestionId });
  expect(selfAccept.error?.code).toBe("unknown-call");

  expect(await window.evaluate(() => globalThis.kowhai.classify.pending())).toHaveLength(1);
  expect(await window.evaluate((id) => globalThis.kowhai.classify.accept(id), suggestionId)).toEqual({ ok: true, folderId: made.id });
  const after = await window.evaluate(() => globalThis.kowhai.library.listPapers());
  expect(after.collections.find((found) => found.id === made.id)?.paperIds).toEqual([paperId]);
  expect(await window.evaluate(() => globalThis.kowhai.classify.pending())).toEqual([]);

  await app.close();
});

test("library-cli lists folders and proposes a suggestion through the open app, and says when the app is closed", async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), "kowhai-library-cli-e2e-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`], env: { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" } });
  const window = await app.firstWindow();
  await expect(window.getByTestId("app-root")).toBeVisible();
  const made = await window.evaluate(() => globalThis.kowhai.library.changeCollection({ kind: "create", name: "Transformers" }));
  if (!made.ok) {
    throw new Error(made.message);
  }

  const folders = await libraryCli(["folders", "list", "--json", "--data-dir", userDataDir]);
  expect(folders.code).toBe(0);
  expect(folders.stdout).toContain(`"id": "${made.id}"`);
  expect(folders.stdout).toContain('"path": "Transformers"');

  const unfiled = await libraryCli(["papers", "list", "--unfiled", "--data-dir", userDataDir]);
  expect(unfiled.code).toBe(0);
  const snapshot = await window.evaluate(() => globalThis.kowhai.library.listPapers());
  const paper = snapshot.papers[0];
  if (paper === undefined) {
    throw new Error("The sample library has no papers");
  }
  expect(unfiled.stdout).toContain(paper.id);

  const file = join(userDataDir, "suggestions.json");
  await writeFile(file, JSON.stringify({ suggestions: [{ paperId: paper.id, folderId: made.id, reason: "Proposed from library-cli" }] }));
  const proposed = await libraryCli(["classify", "propose", file, "--data-dir", userDataDir]);
  expect(proposed.stdout).toContain("1 suggestion(s) stored as pending");

  const pending = await libraryCli(["classify", "pending", "--data-dir", userDataDir]);
  expect(pending.stdout).toContain("Proposed from library-cli");
  await expect.poll(() => window.evaluate(() => globalThis.kowhai.classify.pending().then((items) => items.length))).toBe(1);

  const noAccept = await libraryCli(["classify", "accept", "x", "--data-dir", userDataDir]);
  expect(noAccept.code).toBe(2);

  await app.close();
  const closed = await libraryCli(["folders", "list", "--data-dir", userDataDir]);
  expect(closed.code).toBe(1);
  expect(closed.stderr).toContain("Kowhai is not open");
});
