import process, { argv, stdout } from "node:process";
import { callApp } from "./app-client.ts";
import { changeUsage, isChangeCommand, parseChangeArgs, type ChangeCommand } from "./change-args.ts";
import { changeFolders } from "./change-folders.ts";
import { isJobCommand, jobUsage, parseJobArgs, runJobCommand } from "./job-commands.ts";
import { readPdfText } from "./pdf-text.ts";
import { parseReadArgs, readUsage, type ReadCommand } from "./read-args.ts";
import { readLibrary } from "./read-library.ts";

const program = "kowhai-library";
const outside = `${program} works in a conversation opened from Kowhai.\n`;

function isFolderChange(command: ChangeCommand | ReadCommand): command is ChangeCommand {
  return isChangeCommand(command.kind);
}

async function main(): Promise<void> {
  const args = argv.slice(2);
  if (args.length === 0 || args.includes("--help")) {
    stdout.write(`${readUsage(program)}\n\n${changeUsage(program)}\n\n${jobUsage(program)}\n`);
    return;
  }
  const dataFolder = process.env["KOWHAI_LIBRARY_FOLDER"];
  if (isJobCommand(args[0])) {
    const job = parseJobArgs(args);
    if (!job.ok || dataFolder === undefined || dataFolder === "") {
      stdout.write(job.ok ? outside : `${job.message}\n\n${jobUsage(program)}\n`);
      process.exitCode = 2;
      return;
    }
    const answer = await runJobCommand(job.command, (call, input) => callApp(dataFolder, call, input));
    stdout.write(`${answer.text}\n`);
    process.exitCode = answer.ok ? 0 : 1;
    return;
  }
  const asksForChange = isChangeCommand(args[0]);
  const parsed = asksForChange ? parseChangeArgs(args) : parseReadArgs(args);
  if (!parsed.ok) {
    stdout.write(`${parsed.message}\n\n${asksForChange ? changeUsage(program) : readUsage(program)}\n`);
    process.exitCode = 2;
    return;
  }
  if (dataFolder === undefined || dataFolder === "") {
    stdout.write(outside);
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
