import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const cliDir = resolve(appDir, "../../tools/library-cli");

function startMcp(dataDir) {
  const child = spawn(process.execPath, ["--import", "tsx", join(cliDir, "src/index.ts"), "mcp", "--data-dir", dataDir], { cwd: cliDir, stdio: ["pipe", "pipe", "inherit"] });
  const waiting = new Map();
  createInterface({ input: child.stdout }).on("line", (line) => {
    const reply = JSON.parse(line);
    waiting.get(reply.id)?.(reply);
    waiting.delete(reply.id);
  });
  let next = 0;
  return {
    child,
    request(method, params) {
      next += 1;
      const id = next;
      return new Promise((done) => {
        waiting.set(id, done);
        child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
      });
    },
    notify(method) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method })}\n`);
    },
  };
}

const text = (reply) => reply.result?.content?.[0]?.text ?? "";

export async function libraryMcpFeature({ evidence }) {
  const profile = await mkdtemp(join(tmpdir(), "kowhai-verify-library-mcp-"));
  const env = { ...process.env, KOWHAI_SAMPLE_LIBRARY: "1" };
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${profile}`], cwd: appDir, env });
  const mcp = startMcp(profile);
  try {
    const window = await app.firstWindow();
    await window.getByTestId("app-root").waitFor({ state: "visible" });
    const reactors = await window.evaluate(() => globalThis.kowhai.library.changeCollection({ kind: "create", name: "Reactors" }));
    const hello = await mcp.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "verify", version: "1" } });
    mcp.notify("notifications/initialized");
    const tools = (await mcp.request("tools/list")).result?.tools ?? [];
    const names = tools.map((tool) => tool.name);
    const unfiled = JSON.parse(text(await mcp.request("tools/call", { name: "list_papers", arguments: { unfiled: true } })));
    const folders = JSON.parse(text(await mcp.request("tools/call", { name: "list_folders", arguments: {} })));
    const found = JSON.parse(text(await mcp.request("tools/call", { name: "search_papers", arguments: { query: "coolant" } })));
    const proposed = await mcp.request("tools/call", {
      name: "propose_folder_suggestions",
      arguments: { suggestions: [{ paperId: found[0]?.id, folderId: reactors.id, reason: "Proposed by verify over MCP" }] },
    });
    const refusedNew = await mcp.request("tools/call", {
      name: "propose_folder_suggestions",
      arguments: { suggestions: [{ paperId: unfiled[0]?.id, newFolder: { name: "Not allowed" }, reason: "new folder without permission" }] },
    });
    const deletion = await mcp.request("tools/call", {
      name: "propose_deletions",
      arguments: { deletions: [{ folderId: reactors.id, reason: "Deletion asked by verify over MCP" }] },
    });
    const foldersAfterDeletion = JSON.parse(text(await mcp.request("tools/call", { name: "list_folders", arguments: {} })));
    const refusedBoth = await mcp.request("tools/call", {
      name: "propose_deletions",
      arguments: { deletions: [{ paperId: found[0]?.id, folderId: reactors.id, reason: "both at once" }] },
    });
    const unknownTool = await mcp.request("tools/call", { name: "accept_folder_suggestion", arguments: {} });
    await window.getByTestId("nav-tasks").click();
    await window.getByTestId("review-tab-folders").click();
    const shownReason = await window.getByTestId("classify-reason").first().textContent();
    const deletionRow = window.getByTestId("classify-suggestion").filter({ hasText: "Deletion asked by verify over MCP" });
    const deletionShown = await deletionRow.getByTestId("classify-deletion").waitFor({ timeout: 10_000 }).then(() => true, () => false);
    const screenshot = await evidence.screenshot(window, "library-mcp-suggestion.png");
    await app.close();
    const closed = await mcp.request("tools/call", { name: "list_folders", arguments: {} });
    return {
      checks: [
        { name: "initialize answers with the client's protocol version and names the server kowhai", pass: hello.result?.protocolVersion === "2025-06-18" && hello.result?.serverInfo?.name === "kowhai", actual: hello.result },
        {
          name: "tools/list offers six reading and proposing tools and none that accepts or rejects",
          pass: names.length === 6 && names.includes("propose_folder_suggestions") && names.includes("propose_deletions") && !names.some((name) => /accept|reject/u.test(name)),
          actual: names,
        },
        { name: "list_papers with unfiled lists the two sample papers from the open app", pass: Array.isArray(unfiled) && unfiled.length === 2, actual: unfiled.map((paper) => paper.title) },
        { name: "list_folders shows the folder made in the app", pass: folders.length === 1 && folders[0]?.path === "Reactors", actual: folders },
        { name: "search_papers finds the coolant paper", pass: found.length === 1 && found[0]?.title.startsWith("Physics-informed"), actual: found.map((paper) => paper.title) },
        { name: "propose_folder_suggestions stores a suggestion that shows in 任務, 資料夾變更", pass: proposed.result?.isError === false && shownReason === "Proposed by verify over MCP", actual: { proposed: text(proposed), shownReason } },
        {
          name: "propose_deletions asks to delete a folder, which waits in 資料夾變更 and is still in the library",
          pass: deletion.result?.isError === false && deletionShown && foldersAfterDeletion.some((folder) => folder.path === "Reactors"),
          actual: { deletion: text(deletion), deletionShown, foldersAfterDeletion },
        },
        { name: "a deletion naming both a paper and a folder is refused with -32602", pass: refusedBoth.error?.code === -32602, actual: refusedBoth.error },
        { name: "a new folder without allowNewFolders comes back skipped", pass: text(refusedNew).includes("new-folder-not-allowed"), actual: text(refusedNew) },
        { name: "an accept tool does not exist", pass: unknownTool.error?.code === -32602, actual: unknownTool.error },
        { name: "with Kowhai closed a tool call says so as a tool error", pass: closed.result?.isError === true && text(closed).includes("Kowhai is not open"), actual: text(closed) },
      ],
      screenshots: [screenshot],
    };
  } finally {
    mcp.child.stdin.end();
    await app.close().catch(() => app.process().kill());
  }
}
