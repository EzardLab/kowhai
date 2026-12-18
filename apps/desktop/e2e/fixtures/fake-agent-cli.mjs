import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline";

const name = process.argv[2];
const size = () => `${process.stdout.columns}x${process.stdout.rows}`;

console.log(`${name} ready pid=${process.pid}. tty=${process.stdin.isTTY === true}`);
console.log(`apikey=${process.env["ANTHROPIC_API_KEY"] ?? process.env["OPENAI_API_KEY"] ?? "none"}`);

const lines = createInterface({ input: process.stdin, output: process.stdout, prompt: "> " });
lines.prompt();
lines.on("line", (line) => {
  if (line === "size") {
    console.log(`size=${size()}.`);
  } else if (line.startsWith("run ")) {
    const { stdout, stderr, status } = spawnSync(line.slice(4), { shell: true, encoding: "utf8" });
    console.log(`${stdout}${stderr}status=${status}.`);
  } else if (line.startsWith("exit ")) {
    process.exit(Number(line.slice(5)));
  } else {
    console.log(`${name} heard [${line}]`);
  }
  lines.prompt();
});
