import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { readAgentReply, readAgentSocketInfo, type AgentReply } from "../src/main/boundaries/agent-socket-message";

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
