import { parseArgs } from "node:util";

export interface PageRange {
  readonly first: number;
  readonly last: number;
}

export type ReadCommand =
  | { readonly kind: "papers"; readonly words: readonly string[]; readonly folder?: string; readonly limit: number }
  | { readonly kind: "folders" }
  | { readonly kind: "comparisons" }
  | { readonly kind: "comparison"; readonly table: string }
  | { readonly kind: "paper" | "annotations" | "note" | "claims" | "summary"; readonly paper: string }
  | { readonly kind: "text"; readonly paper: string; readonly pages?: PageRange; readonly find?: string };

export type ReadArgs = { readonly ok: true; readonly command: ReadCommand } | { readonly ok: false; readonly message: string };

const defaultLimit = 50;

export function readUsage(program: string): string {
  return [
    `usage: ${program} papers [words...] [--folder <name>] [--limit <n>]   list papers; every word must match`,
    `       ${program} folders                                            list folders and their paper counts`,
    `       ${program} paper <paper>                                      details and abstract of one paper`,
    `       ${program} text <paper> [--pages 3 or 3-8] [--find <words>]   text of its PDF, or the lines with the words`,
    `       ${program} annotations <paper>                                the person's highlights and comments`,
    `       ${program} note <paper>                                       the person's note, as Markdown`,
    `       ${program} claims <paper>                                     claims agents proposed, and which a person confirmed`,
    `       ${program} summary <paper>                                    the paper's AI summary, and whether a person confirmed it`,
    `       ${program} comparisons                                        list comparison tables`,
    `       ${program} comparison <table>                                 a comparison table: each paper's answers, and which wait for a person`,
    "",
    "<paper> is an id from `papers`, the start of one, a DOI or an arXiv id. These commands only read.",
  ].join("\n");
}

function fail(message: string): ReadArgs {
  return { ok: false, message };
}

function wholeNumber(text: string): number | undefined {
  return /^[1-9]\d{0,5}$/.test(text) ? Number(text) : undefined;
}

export function parsePages(text: string): PageRange | undefined {
  const [from = "", to = from, ...rest] = text.split("-");
  const first = wholeNumber(from);
  const last = wholeNumber(to);
  return first === undefined || last === undefined || rest.length > 0 || last < first ? undefined : { first, last };
}

function parseOptions(args: readonly string[]) {
  return parseArgs({
    args: [...args],
    allowPositionals: true,
    options: { folder: { type: "string" }, limit: { type: "string" }, pages: { type: "string" }, find: { type: "string" } },
  });
}

const optionsOf: Readonly<Record<string, readonly string[]>> = { papers: ["folder", "limit"], text: ["pages", "find"] };

export function parseReadArgs(args: readonly string[]): ReadArgs {
  let parsed: ReturnType<typeof parseOptions>;
  try {
    parsed = parseOptions(args);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
  const { values } = parsed;
  const [kind = "", ...rest] = parsed.positionals;
  const unused = Object.keys(values).find((name) => !(optionsOf[kind] ?? []).includes(name));
  if (unused !== undefined) {
    return fail(`--${unused} does not go with ${kind === "" ? "no command" : kind}.`);
  }
  switch (kind) {
    case "papers": {
      const limit = values.limit === undefined ? defaultLimit : wholeNumber(values.limit);
      if (limit === undefined) {
        return fail("--limit needs a whole number above 0.");
      }
      const words = rest.flatMap((each) => each.split(/\s+/u)).filter((word) => word !== "");
      return { ok: true, command: { kind, words, limit, ...(values.folder === undefined ? {} : { folder: values.folder }) } };
    }
    case "folders":
      return rest.length === 0 ? { ok: true, command: { kind } } : fail("folders takes nothing after it.");
    case "comparisons":
      return rest.length === 0 ? { ok: true, command: { kind } } : fail("comparisons takes nothing after it.");
    case "comparison": {
      const table = rest.join(" ").trim();
      return table === "" ? fail("comparison needs a table: its id, the start of it, or its name.") : { ok: true, command: { kind, table } };
    }
    case "paper":
    case "annotations":
    case "note":
    case "claims":
    case "summary":
    case "text": {
      const [paper, ...extra] = rest;
      if (paper === undefined || extra.length > 0) {
        return fail(`${kind} needs one paper.`);
      }
      if (kind !== "text") {
        return { ok: true, command: { kind, paper } };
      }
      const pages = values.pages === undefined ? undefined : parsePages(values.pages);
      if (values.pages !== undefined && pages === undefined) {
        return fail("--pages needs a page such as 3 or a range such as 3-8.");
      }
      const find = values.find?.trim();
      if (find === "") {
        return fail("--find needs some words.");
      }
      return { ok: true, command: { kind, paper, ...(pages === undefined ? {} : { pages }), ...(find === undefined ? {} : { find }) } };
    }
    default:
      return fail(kind === "" ? "Say what to read." : `Unknown command ${kind}.`);
  }
}
