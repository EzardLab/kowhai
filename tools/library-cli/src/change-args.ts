import { parseArgs } from "node:util";

type DeleteKind = "delete-paper" | "delete-folder";

export type ChangeCommand =
  | { readonly kind: "waiting" }
  | { readonly kind: "new-folder"; readonly name: string; readonly parent?: string; readonly reason: string }
  | { readonly kind: DeleteKind; readonly names: readonly string[]; readonly reason: string }
  | { readonly kind: "copy"; readonly papers: readonly string[]; readonly to: string; readonly create: boolean; readonly reason: string }
  | { readonly kind: "move"; readonly papers: readonly string[]; readonly from: string; readonly to: string; readonly create: boolean; readonly reason: string };

export type ChangeArgs = { readonly ok: true; readonly command: ChangeCommand } | { readonly ok: false; readonly message: string };

const optionsOf: ReadonlyMap<string, readonly string[]> = new Map([
  ["waiting", []],
  ["new-folder", ["in", "reason"]],
  ["copy", ["to", "create", "reason"]],
  ["move", ["from", "to", "create", "reason"]],
  ["delete-paper", ["reason"]],
  ["delete-folder", ["reason"]],
]);
const maxPapers = 500;
const maxReason = 500;

export function isChangeCommand(word: string | undefined): boolean {
  return word !== undefined && optionsOf.has(word);
}

export function changeUsage(program: string): string {
  return [
    "Ask for a change. Nothing changes until the person accepts it in Kowhai (任務, 資料夾變更):",
    `       ${program} new-folder <name> [--in <folder>] --reason <why>          make an empty folder`,
    `       ${program} copy <paper...> --to <folder> [--create] --reason <why>   put papers in a folder as well`,
    `       ${program} move <paper...> --from <folder> --to <folder> [--create] --reason <why>`,
    `       ${program} delete-paper <paper...> --reason <why>                    delete papers from the library, with their notes and highlights`,
    `       ${program} delete-folder <folder...> --reason <why>                  delete folders and those inside; papers stay in the library`,
    `       ${program} waiting                                                   changes that still wait`,
    "",
    'Here <paper> is an id, the start of one or a DOI. <folder> is a name or a path such as "Reactors / Fusion".',
    "--create asks for the --to folder to be made when it does not exist.",
  ].join("\n");
}

function fail(message: string): ChangeArgs {
  return { ok: false, message };
}

function isDelete(kind: string): kind is DeleteKind {
  return kind === "delete-paper" || kind === "delete-folder";
}

function parseOptions(args: readonly string[]) {
  return parseArgs({
    args: [...args],
    allowPositionals: true,
    options: { in: { type: "string" }, from: { type: "string" }, to: { type: "string" }, create: { type: "boolean" }, reason: { type: "string" } },
  });
}

export function parseChangeArgs(args: readonly string[]): ChangeArgs {
  let parsed: ReturnType<typeof parseOptions>;
  try {
    parsed = parseOptions(args);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
  const { values } = parsed;
  const [kind = "", ...rest] = parsed.positionals;
  const allowed = optionsOf.get(kind);
  if (allowed === undefined) {
    return fail(`Unknown command ${kind}.`);
  }
  const unused = Object.keys(values).find((name) => !allowed.includes(name));
  if (unused !== undefined) {
    return fail(`--${unused} does not go with ${kind}.`);
  }
  if (kind === "waiting") {
    return rest.length === 0 ? { ok: true, command: { kind } } : fail("waiting takes nothing after it.");
  }
  const reason = values.reason?.trim() ?? "";
  if (reason === "" || reason.length > maxReason) {
    return fail(`${kind} needs --reason with 1 to ${String(maxReason)} characters. The person reads it when deciding.`);
  }
  if (kind === "new-folder") {
    const [name = "", ...extra] = rest;
    if (name.trim() === "" || extra.length > 0) {
      return fail("new-folder needs one name. Put a name with spaces in quotes.");
    }
    return { ok: true, command: { kind, name: name.trim(), reason, ...(values.in === undefined ? {} : { parent: values.in }) } };
  }
  if (isDelete(kind)) {
    const names = rest.map((name) => name.trim());
    return names.length === 0 || names.length > maxPapers || names.includes("")
      ? fail(`${kind} needs 1 to ${String(maxPapers)} ${kind === "delete-paper" ? "papers" : "folders"}.`)
      : { ok: true, command: { kind, names, reason } };
  }
  if (rest.length === 0 || rest.length > maxPapers) {
    return fail(`${kind} needs 1 to ${String(maxPapers)} papers.`);
  }
  const to = values.to?.trim() ?? "";
  if (to === "") {
    return fail(`${kind} needs --to <folder>.`);
  }
  const shared = { papers: rest, to, create: values.create === true, reason };
  if (kind === "copy") {
    return { ok: true, command: { kind, ...shared } };
  }
  const from = values.from?.trim() ?? "";
  return from === "" ? fail("move needs --from <folder>.") : { ok: true, command: { kind: "move", from, ...shared } };
}
