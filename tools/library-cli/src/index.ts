#!/usr/bin/env -S npx tsx
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename } from "node:path";
import process, { argv, stdout } from "node:process";
import { parseExportArgs, runCli, usage } from "./cli.ts";
import { exportCheck, exportFromSyncFolder } from "./export-folder.ts";
import { callApp, defaultDataDir } from "./app-client.ts";
import { importCheck } from "./import-check.ts";
import { parseLibraryArgs, runLibraryCommand } from "./library-commands.ts";
import { serveMcp } from "./mcp-stdio.ts";

const args = argv.slice(2);
const [command, file] = args;

if (command === "import-check" && file !== undefined) {
  const text = await readFile(file, "utf8");
  stdout.write(`${importCheck(text, basename(file))}\n`);
} else if (command === "export-check" && file !== undefined) {
  const result = await exportCheck(file);
  stdout.write(`${result.text}\n`);
  process.exitCode = result.ok ? 0 : 1;
} else if (command === "export") {
  const parsed = parseExportArgs(args.slice(1));
  if (parsed === undefined) {
    stdout.write(`${usage}\n`);
    process.exitCode = 2;
  } else {
    const result = await exportFromSyncFolder({ ...parsed, now: new Date() });
    stdout.write(`${result.text}\n`);
    process.exitCode = result.ok ? 0 : 1;
  }
} else if (command === "mcp") {
  const rest = args.slice(1);
  const dataDirFlag = rest[0] === "--data-dir" ? rest[1] : undefined;
  if (rest.length !== 0 && (rest.length !== 2 || dataDirFlag === undefined || dataDirFlag === "")) {
    stdout.write(`${usage}\n`);
    process.exitCode = 2;
  } else {
    const dataDir =
      dataDirFlag ?? defaultDataDir(process.platform, process.env, homedir());
    await serveMcp(process.stdin, (line) => stdout.write(line), {
      call: (call, input) => callApp(dataDir, call, input),
    });
  }
} else if (command === "papers" || command === "folders" || command === "classify") {
  const parsed = parseLibraryArgs(args);
  if (parsed === undefined) {
    stdout.write(`${usage}\n`);
    process.exitCode = 2;
  } else {
    const dataDir = parsed.dataDir ?? defaultDataDir(process.platform, process.env, homedir());
    const result = await runLibraryCommand(parsed, {
      call: (call, input) => callApp(dataDir, call, input),
      readText: (path) => readFile(path, "utf8"),
    });
    (result.ok ? stdout : process.stderr).write(`${result.text}\n`);
    process.exitCode = result.ok ? 0 : 1;
  }
} else {
  stdout.write(`${runCli(args)}\n`);
}
