import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const mode = process.env["FAKE_CLAUDE_MODE"] ?? "success";
const args = process.argv.slice(2);
const sessionId = "fake-session";

function line(value) {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

function readStdin() {
  return new Promise((done) => {
    let text = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      text += chunk;
    });
    process.stdin.on("end", () => {
      done(text);
    });
  });
}

function flagValue(name) {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

const prompt = await readStdin();

if (mode === "success") {
  line({ type: "system", subtype: "init", session_id: sessionId, model: "fake-model", cwd: process.cwd() });
  line({ type: "system", subtype: "hook_started", session_id: sessionId });
  line({ type: "assistant", session_id: sessionId, message: { content: [{ type: "text", text: `echo: ${prompt}` }] } });
  const schema = flagValue("--json-schema");
  line({
    type: "result",
    subtype: "success",
    is_error: false,
    result: JSON.stringify({ prompt, args, cwd: process.cwd(), hasApiKey: "ANTHROPIC_API_KEY" in process.env }),
    ...(schema === undefined ? {} : { structured_output: { schema: JSON.parse(schema) } }),
    session_id: sessionId,
    num_turns: 1,
    duration_ms: 5,
    total_cost_usd: 0,
  });
} else if (mode === "chunked") {
  const text = `${JSON.stringify({ type: "system", subtype: "init", session_id: sessionId })}\r\n${JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "chunked ok", session_id: sessionId })}`;
  for (let start = 0; start < text.length; start += 7) {
    process.stdout.write(text.slice(start, start + 7));
    await new Promise((done) => setTimeout(done, 1));
  }
} else if (mode === "not-logged-in") {
  line({ type: "system", subtype: "init", session_id: sessionId, model: "fake-model" });
  line({ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login", session_id: sessionId, num_turns: 1, duration_ms: 92, total_cost_usd: 0 });
  process.exitCode = 1;
} else if (mode === "hang") {
  const grandchild = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  writeFileSync(process.env["FAKE_CLAUDE_PID_FILE"] ?? "fake-claude.pid", String(grandchild.pid));
  line({ type: "system", subtype: "init", session_id: sessionId, model: "fake-model" });
  setInterval(() => {}, 1000);
} else if (mode === "crash") {
  process.stderr.write("boom\n");
  process.exitCode = 3;
} else if (mode === "garbage") {
  process.stdout.write("this is not json\n");
} else if (mode === "replay") {
  const seen = process.env["FAKE_CLAUDE_SEEN_FILE"];
  if (seen !== undefined) {
    const pagesDir = "pages";
    const pages = existsSync(pagesDir)
      ? readdirSync(pagesDir).sort().map((name) => ({ name, text: readFileSync(`${pagesDir}/${name}`, "utf8") }))
      : [];
    writeFileSync(seen, JSON.stringify({ prompt, args, pages }));
  }
  process.stdout.write(readFileSync(process.env["FAKE_CLAUDE_REPLAY"] ?? "", "utf8"));
} else if (mode === "no-result") {
  line({ type: "system", subtype: "init", session_id: sessionId });
}
