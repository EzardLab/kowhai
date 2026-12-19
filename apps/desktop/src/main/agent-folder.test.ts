import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, it } from "vitest";
import { libraryCommand, prepareAgentFolder } from "./agent-folder";

function prepare(dataFolder: string, env: Record<string, string | undefined> = process.env) {
  const script = join(dataFolder, "show args.mjs");
  writeFileSync(script, "console.log(JSON.stringify([process.env.KOWHAI_LIBRARY_FOLDER, process.env.ELECTRON_RUN_AS_NODE, ...process.argv.slice(2)]));\n");
  return prepareAgentFolder({ dataFolder, runtime: process.execPath, script, env });
}

it("puts a command on PATH that passes words, spaces and Chinese through unchanged", () => {
  const dataFolder = mkdtempSync(join(tmpdir(), "kowhai 書庫-"));
  const { workFolder, env } = prepare(dataFolder);
  const [file, first] = process.platform === "win32" ? ["cmd.exe", ["/d", "/c", libraryCommand]] : [libraryCommand, []];
  const output = execFileSync(file, [...first, "papers", "heat flux", "溫度"], { cwd: workFolder, env, encoding: "utf8" });
  expect(output.trim()).toBe(JSON.stringify([dataFolder, "1", "papers", "heat flux", "溫度"]));
});

it("rewrites its own guide but keeps the person's instructions", () => {
  const dataFolder = mkdtempSync(join(tmpdir(), "kowhai-agent-"));
  const { workFolder } = prepare(dataFolder);
  expect(readFileSync(join(workFolder, "CLAUDE.md"), "utf8")).toBe("@KOWHAI.md\n");
  writeFileSync(join(workFolder, "CLAUDE.md"), "Answer in Chinese.\n@KOWHAI.md\n");
  writeFileSync(join(workFolder, "KOWHAI.md"), "old");
  prepare(dataFolder);
  expect(readFileSync(join(workFolder, "CLAUDE.md"), "utf8")).toContain("Answer in Chinese.");
  expect(readFileSync(join(workFolder, "KOWHAI.md"), "utf8")).toContain(`${libraryCommand} papers`);
  expect(readFileSync(join(workFolder, "KOWHAI.md"), "utf8")).toContain(`${libraryCommand} move`);
  expect(readFileSync(join(workFolder, "KOWHAI.md"), "utf8")).toContain(`${libraryCommand} delete-folder`);
  expect(readFileSync(join(workFolder, "KOWHAI.md"), "utf8")).toContain(`${libraryCommand} find-papers`);
});

it("keeps the rest of PATH behind it", () => {
  const dataFolder = mkdtempSync(join(tmpdir(), "kowhai-agent-"));
  const { env } = prepare(dataFolder, { PATH: "/usr/bin" });
  expect(env["PATH"]).toBe(`${join(dataFolder, "agent-commands")}${delimiter}/usr/bin`);
});
