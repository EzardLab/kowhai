import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseJson } from "@kowhai/core";
import { z } from "zod";

export const claimsFixturesDir = fileURLToPath(new URL("../../test/fixtures/claims", import.meta.url));

const pagesFile = z.object({ title: z.string(), pages: z.array(z.string()).min(1) });
const checkKind = z.enum(["matched", "other-page", "not-found", "too-short"]);
const expectedFile = z.object({ kinds: z.array(checkKind), recorded: z.boolean() });

export interface ClaimsFixture {
  readonly name: string;
  readonly dir: string;
  readonly title: string;
  readonly pages: readonly string[];
  readonly streamFile: string;
  readonly expected: z.infer<typeof expectedFile>;
}

function readParsed<Schema extends z.ZodType>(schema: Schema, path: string): z.output<Schema> {
  const parsed = parseJson(schema, readFileSync(path, "utf8"));
  if (!parsed.ok) {
    throw new Error(`${path}: ${parsed.error}`);
  }
  return parsed.value;
}

export function loadClaimsFixture(name: string): ClaimsFixture {
  const dir = join(claimsFixturesDir, name);
  const { title, pages } = readParsed(pagesFile, join(dir, "pages.json"));
  return { name, dir, title, pages, streamFile: join(dir, "stream.jsonl"), expected: readParsed(expectedFile, join(dir, "expected.json")) };
}

export function claimsFixtureNames(): string[] {
  return readdirSync(claimsFixturesDir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}
