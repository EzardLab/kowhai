#!/usr/bin/env -S npx tsx
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { argv, stdout } from "node:process";
import { runCli } from "./cli.ts";
import { importCheck } from "./import-check.ts";

const args = argv.slice(2);
const [command, file] = args;

if (command === "import-check" && file !== undefined) {
  const text = await readFile(file, "utf8");
  stdout.write(`${importCheck(text, basename(file))}\n`);
} else {
  stdout.write(`${runCli(args)}\n`);
}
