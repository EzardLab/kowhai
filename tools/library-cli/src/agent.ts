import process, { argv, stdout } from "node:process";
import { readPdfText } from "./pdf-text.ts";
import { parseReadArgs, readUsage } from "./read-args.ts";
import { readLibrary } from "./read-library.ts";

const program = "kowhai-library";

async function main(): Promise<void> {
  const args = argv.slice(2);
  if (args.length === 0 || args.includes("--help")) {
    stdout.write(`${readUsage(program)}\n`);
    return;
  }
  const parsed = parseReadArgs(args);
  if (!parsed.ok) {
    stdout.write(`${parsed.message}\n\n${readUsage(program)}\n`);
    process.exitCode = 2;
    return;
  }
  const dataFolder = process.env["KOWHAI_LIBRARY_FOLDER"];
  if (dataFolder === undefined || dataFolder === "") {
    stdout.write(`${program} works in a conversation opened from Kowhai.\n`);
    process.exitCode = 2;
    return;
  }
  const result = await readLibrary(parsed.command, { dataFolder, readPdf: readPdfText });
  stdout.write(`${result.text}\n`);
  process.exitCode = result.ok ? 0 : 1;
}

main().catch((error: unknown) => {
  stdout.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
