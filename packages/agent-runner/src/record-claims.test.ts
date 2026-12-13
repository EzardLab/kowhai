import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { extractClaims, type CheckedClaim } from "./claims";
import { splitPdfText } from "./page-text";
import { extractPdfPages } from "./pdf-pages";

const source = process.env["KOWHAI_RECORD_PAPER"];
const out = process.env["KOWHAI_RECORD_OUT"];

async function readPages(path: string): Promise<string[]> {
  if (extname(path).toLowerCase() === ".pdf") {
    const read = await extractPdfPages(readFileSync(path));
    if (!read.ok) {
      throw new Error(`Could not read ${path}: ${read.error.kind}`);
    }
    return read.pages;
  }
  if (statSync(path).isFile()) {
    return splitPdfText(readFileSync(path, "utf8"));
  }
  return readdirSync(path)
    .filter((name) => /^page-\d+\.txt$/u.test(name))
    .sort()
    .map((name) => readFileSync(join(path, name), "utf8"));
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
    const pages = await readPages(dir);
    const title = process.env["KOWHAI_RECORD_TITLE"] ?? basename(dir, extname(dir));
    const lines: string[] = [];
    const result = await extractClaims({
      title,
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
      writeFileSync(join(target, "report.md"), report(title, result.claims));
    }
    expect(result.ok).toBe(true);
  }, 16 * 60_000);
});
