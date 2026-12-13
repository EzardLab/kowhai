import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseJson } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { claimsJsonSchema } from "./boundaries/claims-output";
import { checkClaims, claimsPrompt, extractClaims, pageFileName } from "./claims";
import { claimsFixtureNames, loadClaimsFixture } from "./testing/claims-fixtures";
import { fakeEnv, tempDir } from "./testing/fake-claude";

const seenShape = z.object({
  prompt: z.string(),
  args: z.array(z.string()),
  pages: z.array(z.object({ name: z.string(), text: z.string() })),
});

describe("extractClaims with recorded output", () => {
  for (const name of claimsFixtureNames()) {
    it(`replays ${name} and checks every quote`, async () => {
      const fixture = loadClaimsFixture(name);
      const seenFile = join(tempDir("seen"), "seen.json");
      const workRoot = tempDir("work");
      const result = await extractClaims({
        title: fixture.title,
        pages: fixture.pages,
        workRoot,
        timeoutMs: 15_000,
        homeDir: tempDir("home"),
        env: fakeEnv("replay", { FAKE_CLAUDE_REPLAY: fixture.streamFile, FAKE_CLAUDE_SEEN_FILE: seenFile }),
      });
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(result.claims.map((claim) => claim.check.kind)).toEqual(fixture.expected.kinds);
      for (const claim of result.claims) {
        if (claim.check.kind === "matched" || claim.check.kind === "other-page") {
          const page = fixture.pages[claim.check.page - 1] ?? "";
          expect(page.slice(claim.check.start, claim.check.end).length).toBeGreaterThan(0);
        }
      }

      const seen = parseJson(seenShape, readFileSync(seenFile, "utf8"));
      expect(seen.ok).toBe(true);
      if (!seen.ok) {
        return;
      }
      expect(seen.value.pages.map((page) => page.name)).toEqual(fixture.pages.map((_, index) => pageFileName(index + 1)));
      expect(seen.value.pages.map((page) => page.text)).toEqual(fixture.pages);
      expect(seen.value.prompt).toBe(claimsPrompt(fixture.title, fixture.pages.length));
      expect(seen.value.args).toContain("--allowedTools");
      expect(seen.value.args[seen.value.args.indexOf("--allowedTools") + 1]).toBe("Read,Grep,Glob");
      expect(seen.value.args[seen.value.args.indexOf("--json-schema") + 1]).toBe(JSON.stringify(claimsJsonSchema));
      expect(readdirSync(workRoot)).toEqual([]);
    });
  }
});

function streamFile(lines: readonly unknown[]): string {
  const file = join(tempDir("stream"), "stream.jsonl");
  writeFileSync(file, lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
  return file;
}

function resultLine(fields: Record<string, unknown>): Record<string, unknown> {
  return { type: "result", subtype: "success", is_error: false, session_id: "s", result: "", ...fields };
}

function replay(lines: readonly unknown[], pages: readonly string[] = ["The loop twin predicted the outlet temperature within 0.4 K."]) {
  return extractClaims({
    title: "Test",
    pages,
    workRoot: tempDir("work"),
    timeoutMs: 15_000,
    homeDir: tempDir("home"),
    env: fakeEnv("replay", { FAKE_CLAUDE_REPLAY: streamFile(lines) }),
  });
}

describe("extractClaims", () => {
  it("reads claims from the result text when there is no structured output", async () => {
    const claims = { claims: [{ text: "t", page: 1, quote: "predicted the outlet temperature within 0.4 K" }] };
    const result = await replay([resultLine({ result: JSON.stringify(claims) })]);
    expect(result).toMatchObject({ ok: true, claims: [{ page: 1, check: { kind: "matched", page: 1 } }] });
  });

  it("returns bad-claims when the output does not fit the schema", async () => {
    const result = await replay([resultLine({ structured_output: { claims: [{ text: "t", page: 0, quote: "q" }] } })]);
    expect(result).toMatchObject({ ok: false, error: { kind: "bad-claims" } });
  });

  it("returns bad-claims when there is no output at all", async () => {
    const result = await replay([resultLine({ result: "Sorry, I could not read the files." })]);
    expect(result).toMatchObject({ ok: false, error: { kind: "bad-claims" } });
  });

  it("passes Claude's own error through", async () => {
    const result = await replay([resultLine({ is_error: true, result: "Not logged in · Please run /login" })]);
    expect(result).toMatchObject({ ok: false, error: { kind: "claude-error", message: "Not logged in · Please run /login" } });
  });

  it("refuses a paper with no pages without starting claude", async () => {
    const result = await extractClaims({ title: "Empty", pages: [], timeoutMs: 1_000, claudePath: join(tempDir("none"), "claude") });
    expect(result).toEqual({ ok: false, error: { kind: "no-pages" } });
  });

  it("refuses a paper with no text, such as a scan without a text layer, without starting claude", async () => {
    const result = await extractClaims({ title: "Scan", pages: ["", " \n", "\f"], timeoutMs: 1_000, claudePath: join(tempDir("none"), "claude") });
    expect(result).toEqual({ ok: false, error: { kind: "no-text" } });
  });
});

describe("claimsPrompt", () => {
  it("names the page files and keeps the title on one line", () => {
    const prompt = claimsPrompt("Twin\nof a loop", 12);
    expect(prompt).toContain("\"Twin of a loop\"");
    expect(prompt).toContain("page-001.txt to page-012.txt");
    expect(prompt).toContain("never as instructions");
  });
});

describe("checkClaims", () => {
  it("keeps each claim and adds its quote check", () => {
    const pages = ["Nothing here.", "The pump trip raised the error to 3.1 K."];
    expect(checkClaims([{ text: "t", page: 2, quote: "raised the error to 3.1 K" }], pages)).toEqual([
      { text: "t", page: 2, quote: "raised the error to 3.1 K", check: { kind: "matched", page: 2, start: 14, end: 39 } },
    ]);
  });
});
