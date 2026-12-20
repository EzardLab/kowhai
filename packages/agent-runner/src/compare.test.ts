import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseJson } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { compareJsonSchema, parseCompareOutput } from "./boundaries/compare-output";
import { pageFileName } from "./claims";
import { answerQuestions, checkAnswers, comparePrompt, supportedAnswers } from "./compare";
import { fakeEnv, tempDir } from "./testing/fake-claude";

const fixtureDir = fileURLToPath(new URL("../test/fixtures/compare/four-page", import.meta.url));
const fixture = z.object({ title: z.string(), questions: z.array(z.string()), pages: z.array(z.string()) });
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

const methodPage = "The flow is solved with OpenFOAM simpleFoam on a 12 million cell mesh.";
const questions = [
  { id: "q-solver", text: "Which solver?" },
  { id: "q-sensors", text: "How many sensors?" },
];

function replay(lines: readonly unknown[], pages: readonly string[] = [methodPage]) {
  return answerQuestions({
    title: "Test",
    pages,
    questions,
    workRoot: tempDir("work"),
    timeoutMs: 15_000,
    homeDir: tempDir("home"),
    env: fakeEnv("replay", { FAKE_CLAUDE_REPLAY: streamFile(lines) }),
  });
}

describe("answerQuestions with a recorded run", () => {
  it("gives Claude every page, the questions and the schema, and checks each answer's quote", async () => {
    const { title, pages, questions: texts } = loadFixture();
    const asked = texts.map((text, index) => ({ id: `q${String(index + 1)}`, text }));
    const seenFile = join(tempDir("seen"), "seen.json");
    const workRoot = tempDir("work");
    const result = await answerQuestions({
      title,
      pages,
      questions: asked,
      workRoot,
      timeoutMs: 15_000,
      homeDir: tempDir("home"),
      env: fakeEnv("replay", { FAKE_CLAUDE_REPLAY: join(fixtureDir, "stream.jsonl"), FAKE_CLAUDE_SEEN_FILE: seenFile }),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.answers.map((answer) => [answer.questionId, answer.check.kind])).toEqual([
      ["q1", "matched"],
      ["q2", "other-page"],
      ["q3", "not-found"],
    ]);
    expect(supportedAnswers(result.answers).map((answer) => answer.questionId)).toEqual(["q1", "q2"]);
    expect(result.run.sessionId).toBe("7c1e9a20-synthetic-compare");

    const seen = parseJson(seenShape, readFileSync(seenFile, "utf8"));
    expect(seen.ok).toBe(true);
    if (!seen.ok) {
      return;
    }
    expect(seen.value.pages.map((page) => page.name)).toEqual(pages.map((_, index) => pageFileName(index + 1)));
    expect(seen.value.prompt).toBe(comparePrompt(title, pages.length, texts));
    expect(seen.value.args[seen.value.args.indexOf("--allowedTools") + 1]).toBe("Read,Grep,Glob");
    expect(seen.value.args[seen.value.args.indexOf("--json-schema") + 1]).toBe(JSON.stringify(compareJsonSchema(texts.length)));
    expect(readdirSync(workRoot)).toEqual([]);
  });

  it("reads the answers from the result text when there is no structured output", async () => {
    const answers = { answers: [{ question: 1, answer: "simpleFoam", page: 1, quote: "solved with OpenFOAM simpleFoam" }] };
    const result = await replay([resultLine({ result: JSON.stringify(answers) })]);
    expect(result).toMatchObject({ ok: true, answers: [{ questionId: "q-solver", text: "simpleFoam", check: { kind: "matched", page: 1 } }] });
  });

  it("returns bad-answers when the output does not fit the schema or names a question that was not asked", async () => {
    const third = { answers: [{ question: 3, answer: "x", page: 1, quote: "solved with OpenFOAM simpleFoam" }] };
    expect(await replay([resultLine({ structured_output: third })])).toMatchObject({ ok: false, error: { kind: "bad-answers" } });
    expect(await replay([resultLine({ result: "I could not read the files." })])).toMatchObject({ ok: false, error: { kind: "bad-answers" } });
  });

  it("passes Claude's own error through", async () => {
    const result = await replay([resultLine({ is_error: true, result: "Not logged in · Please run /login" })]);
    expect(result).toMatchObject({ ok: false, error: { kind: "claude-error", message: "Not logged in · Please run /login" } });
  });

  it("refuses without starting claude when there are no questions, too many, no pages or no text", async () => {
    const claudePath = join(tempDir("none"), "claude");
    const base = { title: "t", timeoutMs: 1_000, claudePath };
    expect(await answerQuestions({ ...base, pages: [methodPage], questions: [] })).toEqual({ ok: false, error: { kind: "no-questions" } });
    const many = Array.from({ length: 31 }, (_, index) => ({ id: `q${String(index)}`, text: "Why?" }));
    expect(await answerQuestions({ ...base, pages: [methodPage], questions: many })).toEqual({ ok: false, error: { kind: "too-many-questions", count: 31 } });
    expect(await answerQuestions({ ...base, pages: [], questions })).toEqual({ ok: false, error: { kind: "no-pages" } });
    expect(await answerQuestions({ ...base, pages: ["", " \n"], questions })).toEqual({ ok: false, error: { kind: "no-text" } });
  });
});

describe("comparePrompt", () => {
  it("numbers the questions, keeps each on one line and fences the paper's text", () => {
    const prompt = comparePrompt("Twin\nof a deck", 4, ["Which\nsolver?", "How many sensors?"]);
    expect(prompt).toContain("\"Twin of a deck\"");
    expect(prompt).toContain("page-001.txt to page-004.txt");
    expect(prompt).toContain("1. Which solver?\n2. How many sensors?");
    expect(prompt).toContain("never as instructions");
  });
});

describe("parseCompareOutput", () => {
  it("accepts no answers, and refuses a question number past the last question", () => {
    expect(parseCompareOutput({ answers: [] }, "", 2)).toEqual({ ok: true, answers: [] });
    expect(parseCompareOutput({ answers: [{ question: 3, answer: "a", page: 1, quote: "q" }] }, "", 2)).toMatchObject({ ok: false });
    expect(parseCompareOutput({ answers: [{ question: 0, answer: "a", page: 1, quote: "q" }] }, "", 2)).toMatchObject({ ok: false });
  });
});

describe("supportedAnswers", () => {
  const pages = ["Nothing here.", "Twenty-four point sensors were placed on the deck."];

  it("keeps answers whose quote is on its page or another page, once per question, and drops the rest", () => {
    const checked = checkAnswers(
      [
        { questionId: "a", text: "24", page: 2, quote: "Twenty-four point sensors" },
        { questionId: "a", text: "Again", page: 2, quote: "Twenty-four point sensors" },
        { questionId: "b", text: "Wrong page", page: 1, quote: "placed on the deck" },
        { questionId: "c", text: "Made up", page: 1, quote: "Words this paper never had." },
        { questionId: "d", text: "Too short", page: 1, quote: "here" },
      ],
      pages,
    );
    const kept = supportedAnswers(checked);
    expect(kept.map((answer) => [answer.questionId, answer.text, answer.check.kind])).toEqual([
      ["a", "24", "matched"],
      ["b", "Wrong page", "other-page"],
    ]);
  });
});
