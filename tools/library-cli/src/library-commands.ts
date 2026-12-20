import {
  readLibrary,
  readJson,
  readSuggestions,
  type CliFolder,
  type CliLibrary,
  type CliPaper,
  type CliSuggestion,
} from "./boundaries/app-messages.ts";
import type { AppCall } from "./app-client.ts";

export type LibraryCommand =
  | {
      readonly kind: "papers-list";
      readonly folderId?: string;
      readonly unfiled: boolean;
    }
  | { readonly kind: "papers-search"; readonly query: string }
  | { readonly kind: "folders-list" }
  | { readonly kind: "classify-pending" }
  | {
      readonly kind: "classify-propose";
      readonly file: string;
      readonly allowNewFolders: boolean;
    };

export interface LibraryArgs {
  readonly command: LibraryCommand;
  readonly json: boolean;
  readonly dataDir: string | undefined;
}

export interface CommandResult {
  readonly ok: boolean;
  readonly text: string;
}

export interface CommandDeps {
  readonly call: (call: string, input?: unknown) => Promise<AppCall>;
  readonly readText: (path: string) => Promise<string>;
}

interface Flags {
  readonly words: string[];
  readonly json: boolean;
  readonly unfiled: boolean;
  readonly allowNewFolders: boolean;
  readonly folderId: string | undefined;
  readonly dataDir: string | undefined;
}

function readFlags(args: readonly string[]): Flags | undefined {
  const words: string[] = [];
  let json = false;
  let unfiled = false;
  let allowNewFolders = false;
  let folderId: string | undefined;
  let dataDir: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (arg === "--json") {
      json = true;
    } else if (arg === "--unfiled") {
      unfiled = true;
    } else if (arg === "--allow-new-folders") {
      allowNewFolders = true;
    } else if (arg === "--folder" || arg === "--data-dir") {
      const value = args[index + 1];
      if (value === undefined || value === "" || value.startsWith("--")) {
        return undefined;
      }
      if (arg === "--folder") {
        folderId = value;
      } else {
        dataDir = value;
      }
      index += 1;
    } else if (arg.startsWith("--")) {
      return undefined;
    } else {
      words.push(arg);
    }
  }
  return { words, json, unfiled, allowNewFolders, folderId, dataDir };
}

function commandOf(flags: Flags): LibraryCommand | undefined {
  const [group, action, ...rest] = flags.words;
  const key = `${group ?? ""} ${action ?? ""}`;
  if (
    key === "papers list" &&
    rest.length === 0 &&
    !(flags.unfiled && flags.folderId !== undefined)
  ) {
    return {
      kind: "papers-list",
      unfiled: flags.unfiled,
      ...(flags.folderId === undefined ? {} : { folderId: flags.folderId }),
    };
  }
  if (key === "papers search" && rest.length > 0) {
    return { kind: "papers-search", query: rest.join(" ") };
  }
  if (key === "folders list" && rest.length === 0) {
    return { kind: "folders-list" };
  }
  if (key === "classify pending" && rest.length === 0) {
    return { kind: "classify-pending" };
  }
  const [file] = rest;
  if (key === "classify propose" && file !== undefined && rest.length === 1) {
    return {
      kind: "classify-propose",
      file,
      allowNewFolders: flags.allowNewFolders,
    };
  }
  return undefined;
}

export function parseLibraryArgs(
  args: readonly string[],
): LibraryArgs | undefined {
  const flags = readFlags(args);
  const command = flags === undefined ? undefined : commandOf(flags);
  return flags === undefined || command === undefined
    ? undefined
    : { command, json: flags.json, dataDir: flags.dataDir };
}

export function folderPaths(
  folders: readonly CliFolder[],
): Map<string, string> {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const paths = new Map<string, string>();
  const pathOf = (folder: CliFolder, seen: ReadonlySet<string>): string => {
    const known = paths.get(folder.id);
    if (known !== undefined) {
      return known;
    }
    const parent =
      folder.parentId === undefined ? undefined : byId.get(folder.parentId);
    const path =
      parent === undefined || seen.has(parent.id)
        ? folder.name
        : `${pathOf(parent, new Set([...seen, folder.id]))} / ${folder.name}`;
    paths.set(folder.id, path);
    return path;
  };
  for (const folder of folders) {
    pathOf(folder, new Set([folder.id]));
  }
  return paths;
}

function paperRows(
  library: CliLibrary,
  papers: readonly CliPaper[],
): Record<string, unknown>[] {
  const paths = folderPaths(library.folders);
  return papers.map((paper) => ({
    id: paper.id,
    title: paper.title,
    firstAuthor: paper.authors[0] ?? null,
    year: paper.year ?? null,
    doi: paper.doi ?? null,
    folders: library.folders
      .filter((folder) => folder.paperIds.includes(paper.id))
      .map((folder) => ({
        id: folder.id,
        path: paths.get(folder.id) ?? folder.name,
      })),
  }));
}

function cell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (Array.isArray(value)) {
    return value
      .map((item: unknown) =>
        typeof item === "object" && item !== null
          ? String(Reflect.get(item, "path"))
          : String(item),
      )
      .join("; ");
  }
  return typeof value === "string"
    ? value.replace(/\s+/gu, " ")
    : JSON.stringify(value);
}

function table(
  rows: readonly Record<string, unknown>[],
  columns: readonly string[],
  empty: string,
): string {
  if (rows.length === 0) {
    return empty;
  }
  const lines = [
    columns,
    ...rows.map((row) => columns.map((column) => cell(row[column]))),
  ];
  const widths = columns.map((_, index) =>
    Math.min(60, Math.max(...lines.map((line) => (line[index] ?? "").length))),
  );
  return lines
    .map((line) =>
      line
        .map((value, index) =>
          value.length > (widths[index] ?? 0)
            ? `${value.slice(0, (widths[index] ?? 1) - 1)}…`
            : value.padEnd(widths[index] ?? 0),
        )
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
}

function output(json: boolean, value: unknown, human: string): CommandResult {
  return { ok: true, text: json ? JSON.stringify(value, null, 2) : human };
}

function matches(paper: CliPaper, words: readonly string[]): boolean {
  const haystack = [
    paper.title,
    ...paper.authors,
    paper.abstract ?? "",
    paper.doi ?? "",
  ]
    .join(" ")
    .toLocaleLowerCase();
  return words.every((word) => haystack.includes(word));
}

async function library(deps: CommandDeps): Promise<CliLibrary | CommandResult> {
  const answer = await deps.call("library:list-papers");
  if (!answer.ok) {
    return { ok: false, text: answer.message };
  }
  return (
    readLibrary(answer.value) ?? {
      ok: false,
      text: "Kowhai sent a paper list this library-cli does not understand",
    }
  );
}

function suggestionRows(
  suggestions: readonly CliSuggestion[],
): Record<string, unknown>[] {
  return suggestions.map((item) => {
    if (item.deletes !== undefined) {
      return {
        id: item.id,
        paper: item.deletes === "paper" ? (item.paperTitle ?? "(untitled)") : "(folder)",
        folder: item.deletes === "paper" ? "delete from the library" : `delete ${item.folder}`,
        reason: item.reason,
      };
    }
    const folder = item.newFolder ? `${item.folder} (new)` : item.folder;
    return {
      id: item.id,
      paper: item.paperTitle ?? "(empty folder)",
      folder:
        item.fromFolder === undefined
          ? folder
          : `${item.fromFolder} -> ${folder}`,
      reason: item.reason,
    };
  });
}

const proposalHelp =
  'The file must be JSON like {"suggestions": [{"paperId": "...", "folderId": "...", "reason": "..."}]} (at most 500 suggestions, each reason at most 500 characters); use "newFolder": {"name": "...", "parentId": "..."} instead of folderId only with --allow-new-folders.';

async function propose(
  command: Extract<LibraryCommand, { kind: "classify-propose" }>,
  json: boolean,
  deps: CommandDeps,
): Promise<CommandResult> {
  let raw: string;
  try {
    raw = await deps.readText(command.file);
  } catch (error) {
    return {
      ok: false,
      text: `Could not read ${command.file}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  const body = readJson(raw);
  const suggestions: unknown =
    typeof body === "object" && body !== null
      ? Reflect.get(body, "suggestions")
      : undefined;
  if (!Array.isArray(suggestions)) {
    return { ok: false, text: proposalHelp };
  }
  return proposeSuggestions(
    suggestions,
    command.allowNewFolders,
    json,
    deps.call,
    proposalHelp,
  );
}

export async function proposeSuggestions(
  suggestions: readonly unknown[],
  allowNewFolders: boolean,
  json: boolean,
  call: CommandDeps["call"],
  help: string,
): Promise<CommandResult> {
  const answer = await call("classify:propose", {
    suggestions,
    allowNewFolders,
  });
  if (!answer.ok) {
    return {
      ok: false,
      text: answer.message.includes("bad-input")
        ? `${answer.message}\n${help}`
        : answer.message,
    };
  }
  const value = answer.value;
  const ok =
    typeof value === "object" &&
    value !== null &&
    Reflect.get(value, "ok") === true;
  if (!ok) {
    const message: unknown =
      typeof value === "object" && value !== null
        ? Reflect.get(value, "message")
        : undefined;
    return {
      ok: false,
      text:
        typeof message === "string"
          ? message
          : "Kowhai did not store the suggestions",
    };
  }
  const proposed: unknown = Reflect.get(value, "proposed");
  const skipped: unknown = Reflect.get(value, "skipped");
  const proposedCount = Array.isArray(proposed) ? proposed.length : 0;
  const skippedRows = Array.isArray(skipped)
    ? skipped.map((item: unknown) =>
        typeof item === "object" && item !== null
          ? `  ${String(Reflect.get(item, "paperId"))}: ${String(Reflect.get(item, "reason"))}`
          : "",
      )
    : [];
  const human = [
    `${String(proposedCount)} suggestion(s) stored as pending. Accept or reject them in Kowhai.`,
    ...(skippedRows.length === 0
      ? []
      : [`${String(skippedRows.length)} skipped:`, ...skippedRows]),
  ].join("\n");
  return output(json, value, human);
}

export async function runLibraryCommand(
  args: LibraryArgs,
  deps: CommandDeps,
): Promise<CommandResult> {
  const { command, json } = args;
  if (command.kind === "classify-propose") {
    return propose(command, json, deps);
  }
  if (command.kind === "classify-pending") {
    const answer = await deps.call("classify:pending");
    if (!answer.ok) {
      return { ok: false, text: answer.message };
    }
    const suggestions = readSuggestions(answer.value);
    if (suggestions === undefined) {
      return {
        ok: false,
        text: "Kowhai sent suggestions this library-cli does not understand",
      };
    }
    return output(
      json,
      suggestions,
      table(
        suggestionRows(suggestions),
        ["id", "paper", "folder", "reason"],
        "No pending folder suggestions.",
      ),
    );
  }
  const found = await library(deps);
  if ("ok" in found) {
    return found;
  }
  if (command.kind === "folders-list") {
    const paths = folderPaths(found.folders);
    const rows = found.folders
      .map((folder) => ({
        id: folder.id,
        path: paths.get(folder.id) ?? folder.name,
        parentId: folder.parentId ?? null,
        papers: folder.paperIds.length,
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
    return output(
      json,
      rows,
      table(rows, ["id", "path", "papers"], "No folders."),
    );
  }
  const filed = new Set(found.folders.flatMap((folder) => folder.paperIds));
  const inFolder =
    command.kind === "papers-list" && command.folderId !== undefined
      ? new Set(
          found.folders.find((folder) => folder.id === command.folderId)
            ?.paperIds ?? [],
        )
      : undefined;
  if (
    command.kind === "papers-list" &&
    command.folderId !== undefined &&
    !found.folders.some((folder) => folder.id === command.folderId)
  ) {
    return {
      ok: false,
      text: `No folder with id ${command.folderId}. Run library-cli folders list to see the ids.`,
    };
  }
  const words =
    command.kind === "papers-search"
      ? command.query
          .toLocaleLowerCase()
          .split(/\s+/u)
          .filter((word) => word !== "")
      : [];
  const papers = found.papers.filter((paper) => {
    if (command.kind === "papers-search") {
      return matches(paper, words);
    }
    if (inFolder !== undefined) {
      return inFolder.has(paper.id);
    }
    return !command.unfiled || !filed.has(paper.id);
  });
  const rows = paperRows(found, papers);
  return output(
    json,
    rows,
    table(
      rows,
      ["id", "title", "firstAuthor", "year", "doi", "folders"],
      "No papers.",
    ),
  );
}
