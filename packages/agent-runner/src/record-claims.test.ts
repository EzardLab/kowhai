import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { extractClaims, type CheckedClaim } from "./claims";

const source = process.env["KOWHAI_RECORD_PAPER"];
const out = process.env["KOWHAI_RECORD_OUT"];

function readPages(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => /^page-\d+\.txt$/u.test(name))
    .sort()
    .map((name) => readFileSync(join(dir, name), "utf8"));
}

function report(title: string, claims: readonly CheckedClaim[]): string {
  const rows = claims.map((claim, index) => {
    const found = claim.check.kind === "matched" || claim.check.kind === "other-page" ? `p.${claim.check.page}` : "";
    return `| ${index + 1} | ${claim.check.kind} ${found} | ${claim.page} | ${claim.text.replaceAll("|", "\\|")} | ${claim.quote.replaceAll("|", "\\|").replaceAll("\n", " ")} |`;
  });
  return [`# ${title}`, "", "| # | Quote check | Page | Claim | Quote |", "|---|---|---|---|---|", ...rows, ""].join("\n");
}

describe.skipIf(source === undefined || out === undefined)("record a real claude -p run", () => {
  it("runs the claims job on one paper and saves the stream, the checks and a report", async () => {
    const dir = source ?? "";
    const target = out ?? "";
    const pages = readPages(dir);
    const lines: string[] = [];
    const result = await extractClaims({
      title: process.env["KOWHAI_RECORD_TITLE"] ?? basename(dir),
      pages,
      timeoutMs: 15 * 60_000,
      onLine: (line) => {
        lines.push(line);
      },
    });
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, "stream.jsonl"), lines.map((line) => `${line}\n`).join(""));
    writeFileSync(join(target, "result.json"), JSON.stringify(result, null, 2));
    if (result.ok) {
      writeFileSync(join(target, "report.md"), report(process.env["KOWHAI_RECORD_TITLE"] ?? basename(dir), result.claims));
    }
    expect(result.ok).toBe(true);
  }, 16 * 60_000);
});
