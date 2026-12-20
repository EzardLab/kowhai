export interface SocketInfo {
  readonly path: string;
  readonly token: string;
  readonly pid: number;
}

export type AppReply =
  | { readonly id: string | null; readonly ok: true; readonly value: unknown }
  | {
      readonly id: string | null;
      readonly ok: false;
      readonly code: string;
      readonly message: string;
    };

export interface CliPaper {
  readonly id: string;
  readonly title: string;
  readonly authors: readonly string[];
  readonly year: number | undefined;
  readonly doi: string | undefined;
  readonly abstract: string | undefined;
}

export interface CliFolder {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | undefined;
  readonly paperIds: readonly string[];
}

export interface CliLibrary {
  readonly papers: readonly CliPaper[];
  readonly folders: readonly CliFolder[];
}

export interface CliSuggestion {
  readonly id: string;
  readonly paperId?: string;
  readonly paperTitle?: string;
  readonly fromFolder?: string;
  readonly folder: string;
  readonly newFolder: boolean;
  readonly deletes?: "paper" | "folder";
  readonly reason: string;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function readSocketInfo(raw: string): SocketInfo | undefined {
  const found = record(parsed(raw));
  const path = text(found?.["path"]);
  const token = text(found?.["token"]);
  const pid = found?.["pid"];
  return path === undefined ||
    token === undefined ||
    typeof pid !== "number" ||
    !Number.isInteger(pid)
    ? undefined
    : { path, token, pid };
}

export function readAppReply(line: string): AppReply | undefined {
  const found = record(parsed(line));
  if (found === undefined) {
    return undefined;
  }
  const id = found["id"];
  if (typeof id !== "string" && id !== null) {
    return undefined;
  }
  if (found["ok"] === true) {
    return { id, ok: true, value: found["value"] };
  }
  const error = record(found["error"]);
  const code = text(error?.["code"]);
  const message = text(error?.["message"]);
  return found["ok"] === false && code !== undefined && message !== undefined
    ? { id, ok: false, code, message }
    : undefined;
}

function authorName(value: unknown): string | undefined {
  const name = record(value);
  if (name === undefined) {
    return undefined;
  }
  const literal = text(name["literal"]);
  if (literal !== undefined && literal.trim() !== "") {
    return literal.trim();
  }
  const joined = [text(name["given"]), text(name["family"])]
    .filter((part) => part !== undefined && part.trim() !== "")
    .join(" ");
  return joined === "" ? undefined : joined;
}

function yearOf(issued: unknown): number | undefined {
  const parts = record(issued)?.["date-parts"];
  const first: unknown =
    Array.isArray(parts) && Array.isArray(parts[0]) ? parts[0][0] : undefined;
  return typeof first === "number" && Number.isInteger(first)
    ? first
    : undefined;
}

function readPaper(value: unknown): CliPaper | undefined {
  const paper = record(value);
  const id = text(paper?.["id"]);
  const csl = record(paper?.["csl"]);
  if (id === undefined || csl === undefined) {
    return undefined;
  }
  const title = text(csl["title"])?.trim();
  const authors = Array.isArray(csl["author"])
    ? csl["author"].flatMap((author: unknown) => authorName(author) ?? [])
    : [];
  return {
    id,
    title: title === undefined || title === "" ? "(untitled)" : title,
    authors,
    year: yearOf(csl["issued"]),
    doi: text(paper?.["doi"]) ?? text(csl["DOI"]),
    abstract: text(csl["abstract"]),
  };
}

function readFolder(value: unknown): CliFolder | undefined {
  const folder = record(value);
  const id = text(folder?.["id"]);
  const name = text(folder?.["name"]);
  const paperIds = folder?.["paperIds"];
  const parentId = folder?.["parentId"];
  if (
    id === undefined ||
    name === undefined ||
    !Array.isArray(paperIds) ||
    !paperIds.every((paperId) => typeof paperId === "string") ||
    (parentId !== undefined && typeof parentId !== "string")
  ) {
    return undefined;
  }
  return { id, name, parentId, paperIds };
}

function all<T>(
  values: unknown,
  read: (value: unknown) => T | undefined,
): T[] | undefined {
  if (!Array.isArray(values)) {
    return undefined;
  }
  const out: T[] = [];
  for (const value of values) {
    const item = read(value);
    if (item === undefined) {
      return undefined;
    }
    out.push(item);
  }
  return out;
}

export function readLibrary(value: unknown): CliLibrary | undefined {
  const snapshot = record(value);
  const papers = all(snapshot?.["papers"], readPaper);
  const folders = all(snapshot?.["collections"], readFolder);
  return papers === undefined || folders === undefined
    ? undefined
    : { papers, folders };
}

function readSuggestion(value: unknown): CliSuggestion | undefined {
  const item = record(value);
  const target = record(item?.["target"]);
  const id = text(item?.["id"]);
  const paperId = text(item?.["paperId"]);
  const paperTitle = text(item?.["paperTitle"]);
  const reason = text(item?.["reason"]);
  if (
    id === undefined ||
    reason === undefined ||
    target === undefined
  ) {
    return undefined;
  }
  const fromFolder = text(item?.["fromFolderPath"]);
  const shared = {
    id,
    ...(paperId === undefined ? {} : { paperId }),
    ...(paperTitle === undefined ? {} : { paperTitle }),
    ...(fromFolder === undefined ? {} : { fromFolder }),
    reason,
  };
  if (target["kind"] === "existing") {
    const folder = text(target["folderPath"]);
    return folder === undefined
      ? undefined
      : { ...shared, folder, newFolder: false };
  }
  if (target["kind"] === "delete-paper") {
    return { ...shared, folder: "", newFolder: false, deletes: "paper" };
  }
  if (target["kind"] === "delete-folder") {
    const folder = text(target["folderPath"]);
    return folder === undefined
      ? undefined
      : { ...shared, folder, newFolder: false, deletes: "folder" };
  }
  const name = text(target["name"]);
  const parentPath = text(target["parentPath"]);
  if (target["kind"] !== "new" || name === undefined) {
    return undefined;
  }
  return {
    ...shared,
    folder: parentPath === undefined ? name : `${parentPath} / ${name}`,
    newFolder: true,
  };
}

export function readSuggestions(value: unknown): CliSuggestion[] | undefined {
  return all(value, readSuggestion);
}

export type ChangesReply =
  | {
      readonly ok: true;
      readonly proposed: number;
      readonly skipped: readonly {
        readonly index: number;
        readonly reason: string;
      }[];
    }
  | { readonly ok: false; readonly message: string };

function readSkip(
  value: unknown,
): { readonly index: number; readonly reason: string } | undefined {
  const skip = record(value);
  const index = skip?.["index"];
  const reason = text(skip?.["reason"]);
  return typeof index === "number" && reason !== undefined
    ? { index, reason }
    : undefined;
}

export function readChangesReply(value: unknown): ChangesReply | undefined {
  const reply = record(value);
  if (reply?.["ok"] === false) {
    const message = text(reply["message"]);
    return message === undefined ? undefined : { ok: false, message };
  }
  const proposed = reply?.["proposed"];
  const skipped = all(reply?.["skipped"], readSkip);
  return reply?.["ok"] !== true ||
    typeof proposed !== "number" ||
    skipped === undefined
    ? undefined
    : { ok: true, proposed, skipped };
}

export type JobStartReply =
  | { readonly ok: true; readonly taskId: string; readonly place?: number }
  | { readonly ok: false; readonly message: string };

export function readJobStartReply(value: unknown): JobStartReply | undefined {
  const reply = record(value);
  const taskId = text(reply?.["taskId"]);
  const message = text(reply?.["message"]);
  const place = reply?.["place"];
  if (reply?.["ok"] === true && taskId !== undefined) {
    return typeof place === "number" && Number.isInteger(place) && place > 0 ? { ok: true, taskId, place } : { ok: true, taskId };
  }
  return reply?.["ok"] === false && message !== undefined
    ? { ok: false, message }
    : undefined;
}

export interface CliTask {
  readonly kind: string;
  readonly state: string;
  readonly subject: string;
  readonly startedAt: string;
  readonly proposed: number;
  readonly waiting: number;
  readonly problem: string | undefined;
}

function readTask(value: unknown): CliTask | undefined {
  const task = record(value);
  const kind = text(task?.["kind"]);
  const state = text(task?.["state"]);
  const subject = text(task?.["subject"]);
  const startedAt = text(task?.["startedAt"]);
  const problem = text(task?.["problem"]);
  const proposed = task?.["proposed"];
  const waiting = task?.["waiting"];
  return kind === undefined ||
    state === undefined ||
    subject === undefined ||
    startedAt === undefined ||
    typeof proposed !== "number" ||
    typeof waiting !== "number"
    ? undefined
    : { kind, state, subject, startedAt, proposed, waiting, problem };
}

export function readTasks(value: unknown): CliTask[] | undefined {
  return all(value, readTask);
}

export function readJson(raw: string): unknown {
  return parsed(raw);
}

export interface CliComparison {
  readonly id: string;
  readonly name: string;
  readonly papers: number;
  readonly questions: number;
  readonly waiting: number;
}

function readComparison(value: unknown): CliComparison | undefined {
  const table = record(value);
  const id = text(table?.["id"]);
  const name = text(table?.["name"]);
  const papers = table?.["papers"];
  const questions = table?.["questions"];
  const waiting = table?.["waiting"];
  return id === undefined ||
    name === undefined ||
    typeof papers !== "number" ||
    typeof questions !== "number" ||
    typeof waiting !== "number"
    ? undefined
    : { id, name, papers, questions, waiting };
}

export function readComparisons(value: unknown): CliComparison[] | undefined {
  return all(value, readComparison);
}
