import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseJson } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { summaryJsonSchema } from "./boundaries/summary-output";
import { pageFileName } from "./claims";
import { summaryPrompt, summaryText, supportedSentences, writeSummary } from "./summary";
import { fakeEnv, tempDir } from "./testing/fake-claude";

const fixtureDir = fileURLToPath(new URL("../test/fixtures/summary/eight-page", import.meta.url));
const fixture = z.object({ title: z.string(), pages: z.array(z.string()) });
const seenShape = z.object({ prompt: z.string(), args: z.array(z.string()), pages: z.array(z.object({ name: z.string(), text: z.string() })) });

function loadFixture(): z.infer<typeof fixture> {
  const parsed = parseJson(fixture, readFileSync(join(fixtureDir, "pages.json"), "utf8"));
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }
  return parsed.value;
}

function streamFile(lines: readonly unknown[]): string {
  const file = join(tempDir("stream"), "stream.jsonl");
  writeFileSync(file, lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
  return file;
}

function resultLine(fields: Record<string, unknown>): Record<string, unknown> {
  return { type: "result", subtype: "success", is_error: false, session_id: "s", result: "", ...fields };
}

const loopPage = "The loop twin predicted the outlet temperature within 0.4 K.";

function replay(lines: readonly unknown[], pages: readonly string[] = [loopPage]) {
  return writeSummary({
    title: "Test",
    pages,
    workRoot: tempDir("work"),
    timeoutMs: 15_000,
    homeDir: tempDir("home"),
    env: fakeEnv("replay", { FAKE_CLAUDE_REPLAY: streamFile(lines) }),
  });
}

describe("writeSummary with a recorded run", () => {
  it("gives Claude every page, the summary prompt and schema, and checks each sentence's quote", async () => {
    const { title, pages } = loadFixture();
    const seenFile = join(tempDir("seen"), "seen.json");
    const workRoot = tempDir("work");
    const result = await writeSummary({
      title,
      pages,
      workRoot,
      timeoutMs: 15_000,
      homeDir: tempDir("home"),
      env: fakeEnv("replay", { FAKE_CLAUDE_REPLAY: join(fixtureDir, "stream.jsonl"), FAKE_CLAUDE_SEEN_FILE: seenFile }),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.sentences.map((sentence) => sentence.check.kind)).toEqual(["matched", "matched", "matched"]);
    expect(result.sentences.map((sentence) => sentence.page)).toEqual([1, 2, 6]);
    expect(result.run.sessionId).toBe("5b2d7c40-synthetic-summary");

    const seen = parseJson(seenShape, readFileSync(seenFile, "utf8"));
    expect(seen.ok).toBe(true);
    if (!seen.ok) {
      return;
    }
    expect(seen.value.pages.map((page) => page.name)).toEqual(pages.map((_, index) => pageFileName(index + 1)));
    expect(seen.value.prompt).toBe(summaryPrompt(title, pages.length));
    expect(seen.value.args[seen.value.args.indexOf("--allowedTools") + 1]).toBe("Read,Grep,Glob");
    expect(seen.value.args[seen.value.args.indexOf("--json-schema") + 1]).toBe(JSON.stringify(summaryJsonSchema));
    expect(readdirSync(workRoot)).toEqual([]);
  });

  it("reads the sentences from the result text when there is no structured output", async () => {
    const sentences = { sentences: [{ text: "The twin is accurate.", page: 1, quote: "predicted the outlet temperature within 0.4 K" }] };
    const result = await replay([resultLine({ result: JSON.stringify(sentences) })]);
    expect(result).toMatchObject({ ok: true, sentences: [{ text: "The twin is accurate.", check: { kind: "matched", page: 1 } }] });
  });

  it("returns bad-summary when the output does not fit the schema", async () => {
    const four = Array.from({ length: 4 }, () => ({ text: "t", page: 1, quote: "predicted the outlet temperature" }));
    expect(await replay([resultLine({ structured_output: { sentences: four } })])).toMatchObject({ ok: false, error: { kind: "bad-summary" } });
    expect(await replay([resultLine({ result: "I could not read the files." })])).toMatchObject({ ok: false, error: { kind: "bad-summary" } });
  });

  it("passes Claude's own error through", async () => {
    const result = await replay([resultLine({ is_error: true, result: "Not logged in · Please run /login" })]);
    expect(result).toMatchObject({ ok: false, error: { kind: "claude-error", message: "Not logged in · Please run /login" } });
  });

  it("refuses a paper with no pages or no text without starting claude", async () => {
    const claudePath = join(tempDir("none"), "claude");
    expect(await writeSummary({ title: "Empty", pages: [], timeoutMs: 1_000, claudePath })).toEqual({ ok: false, error: { kind: "no-pages" } });
    expect(await writeSummary({ title: "Scan", pages: ["", " \n"], timeoutMs: 1_000, claudePath })).toEqual({ ok: false, error: { kind: "no-text" } });
  });
});

describe("summaryPrompt", () => {
  it("asks for three sentences, each with a quote, and keeps the title on one line", () => {
    const prompt = summaryPrompt("Twin\nof a loop", 8);
    expect(prompt).toContain("\"Twin of a loop\"");
    expect(prompt).toContain("page-001.txt to page-008.txt");
    expect(prompt).toContain("three sentences");
    expect(prompt).toContain("never as instructions");
  });
});

describe("supportedSentences and summaryText", () => {
  const pages = ["Nothing here.", "The pump trip raised the error to 3.1 K."];

  it("keeps a sentence whose quote is on its page or another page, and drops the rest", () => {
    const sentences = [
      { text: "The trip raised the error.", page: 2, quote: "raised the error to 3.1 K" },
      { text: "Said on the wrong page.", page: 1, quote: "The pump trip raised the error" },
      { text: "Made up.", page: 1, quote: "Words this paper never had." },
      { text: "Too short.", page: 1, quote: "here" },
    ];
    const kept = supportedSentences(sentences, pages);
    expect(kept.map((sentence) => sentence.text)).toEqual(["The trip raised the error.", "Said on the wrong page."]);
    expect(kept.map((sentence) => sentence.check.kind)).toEqual(["matched", "other-page"]);
  });

  it("joins the kept sentences into one paragraph", () => {
    expect(summaryText([{ text: " First. " }, { text: "Second\nline." }])).toBe("First. Second line.");
  });
});
