import process, { argv, stdout } from "node:process";
import { callApp } from "./app-client.ts";
import { changeUsage, isChangeCommand, parseChangeArgs, type ChangeCommand } from "./change-args.ts";
import { changeFolders } from "./change-folders.ts";
import { readPdfText } from "./pdf-text.ts";
import { parseReadArgs, readUsage, type ReadCommand } from "./read-args.ts";
import { readLibrary } from "./read-library.ts";

const program = "kowhai-library";

function isFolderChange(command: ChangeCommand | ReadCommand): command is ChangeCommand {
  return isChangeCommand(command.kind);
}

async function main(): Promise<void> {
  const args = argv.slice(2);
  if (args.length === 0 || args.includes("--help")) {
    stdout.write(`${readUsage(program)}\n\n${changeUsage(program)}\n`);
    return;
  }
  const asksForChange = isChangeCommand(args[0]);
  const parsed = asksForChange ? parseChangeArgs(args) : parseReadArgs(args);
  if (!parsed.ok) {
    stdout.write(`${parsed.message}\n\n${asksForChange ? changeUsage(program) : readUsage(program)}\n`);
    process.exitCode = 2;
    return;
  }
  const dataFolder = process.env["KOWHAI_LIBRARY_FOLDER"];
  if (dataFolder === undefined || dataFolder === "") {
    stdout.write(`${program} works in a conversation opened from Kowhai.\n`);
    process.exitCode = 2;
    return;
  }
  const { command } = parsed;
  const result = isFolderChange(command)
    ? await changeFolders(command, (call, input) => callApp(dataFolder, call, input))
    : await readLibrary(command, { dataFolder, readPdf: readPdfText });
  stdout.write(`${result.text}\n`);
  process.exitCode = result.ok ? 0 : 1;
}

main().catch((error: unknown) => {
  stdout.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
