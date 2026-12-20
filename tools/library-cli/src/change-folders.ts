import type { AppCall } from "./app-client.ts";
import { readChangesReply, readLibrary, type CliFolder, type CliLibrary } from "./boundaries/app-messages.ts";
import type { ChangeCommand } from "./change-args.ts";
import { folderPaths, runLibraryCommand, type CommandResult } from "./library-commands.ts";

export type CallApp = (call: string, input?: unknown) => Promise<AppCall>;

type Found<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };
type NewPlace = { readonly newFolder: { readonly name: string; readonly parentId?: string } };
type Place = { readonly folderId: string } | NewPlace;

const shortestIdStart = 4;
const pathSeparator = " / ";

const skipReasons: ReadonlyMap<string, string> = new Map([
  ["paper-not-found", "the paper is not in the library"],
  ["collection-not-found", "the folder is not there any more"],
  ["already-in-collection", "the paper is already in that folder"],
  ["not-in-collection", "the paper is not in the --from folder"],
  ["collection-exists", "there is already a folder with that name there"],
  ["already-pending", "the same change already waits for the person"],
  ["duplicate", "it was asked for twice"],
]);

function folded(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
}

function foldersCalled(folders: readonly CliFolder[], wanted: string): readonly CliFolder[] {
  const paths = folderPaths(folders);
  const key = folded(wanted);
  const byPath = folders.filter((folder) => folded(paths.get(folder.id) ?? folder.name) === key);
  return byPath.length > 0 ? byPath : folders.filter((folder) => folded(folder.name) === key);
}

function findFolder(folders: readonly CliFolder[], wanted: string): Found<CliFolder> {
  const [found, ...others] = foldersCalled(folders, wanted);
  if (found === undefined) {
    return { ok: false, message: `No folder called ${wanted}. \`folders\` lists them.` };
  }
  if (others.length > 0) {
    const paths = folderPaths(folders);
    const choices = [found, ...others].map((folder) => paths.get(folder.id) ?? folder.name).join("; ");
    return { ok: false, message: `Several folders are called ${wanted}: ${choices}. Give the whole path.` };
  }
  return { ok: true, value: found };
}

function newPlace(folders: readonly CliFolder[], name: string, parent: string | undefined): Found<NewPlace> {
  if (parent === undefined) {
    return { ok: true, value: { newFolder: { name } } };
  }
  const found = findFolder(folders, parent);
  return found.ok ? { ok: true, value: { newFolder: { name, parentId: found.value.id } } } : found;
}

function findPlace(folders: readonly CliFolder[], wanted: string, create: boolean): Found<Place> {
  if (foldersCalled(folders, wanted).length > 0) {
    const found = findFolder(folders, wanted);
    return found.ok ? { ok: true, value: { folderId: found.value.id } } : found;
  }
  if (!create) {
    return { ok: false, message: `No folder called ${wanted}. \`folders\` lists them, and --create asks for a new one.` };
  }
  const cut = wanted.lastIndexOf(pathSeparator);
  return cut < 0 ? newPlace(folders, wanted, undefined) : newPlace(folders, wanted.slice(cut + pathSeparator.length).trim(), wanted.slice(0, cut));
}

export function findPaperId(library: CliLibrary, wanted: string): Found<string> {
  const key = wanted.toLowerCase();
  const exact = library.papers.find((paper) => paper.id === wanted || paper.doi?.toLowerCase() === key);
  if (exact !== undefined) {
    return { ok: true, value: exact.id };
  }
  const [found, ...others] = key.length < shortestIdStart ? [] : library.papers.filter((paper) => paper.id.toLowerCase().startsWith(key));
  if (found === undefined) {
    return { ok: false, message: `No paper ${wanted}. \`papers\` lists their ids.` };
  }
  return others.length === 0 ? { ok: true, value: found.id } : { ok: false, message: `Several papers start with ${wanted}. Give more of the id.` };
}

function deletionOf(kind: "delete-paper" | "delete-folder", wanted: string, library: CliLibrary): Found<Record<string, unknown>> {
  if (kind === "delete-paper") {
    const paper = findPaperId(library, wanted);
    return paper.ok ? { ok: true, value: { paperId: paper.value } } : paper;
  }
  const folder = findFolder(library.folders, wanted);
  return folder.ok ? { ok: true, value: { folderId: folder.value.id } } : folder;
}

function askedFor(command: Exclude<ChangeCommand, { kind: "waiting" }>): readonly string[] {
  if (command.kind === "new-folder") {
    return [command.name];
  }
  return "names" in command ? command.names : command.papers;
}

function changesFor(command: Exclude<ChangeCommand, { kind: "waiting" }>, library: CliLibrary): Found<readonly Record<string, unknown>[]> {
  const { reason } = command;
  if (command.kind === "new-folder") {
    const place = newPlace(library.folders, command.name, command.parent);
    return place.ok ? { ok: true, value: [{ kind: "create", newFolder: place.value.newFolder, reason }] } : place;
  }
  if ("names" in command) {
    const deletions: Record<string, unknown>[] = [];
    for (const wanted of command.names) {
      const found = deletionOf(command.kind, wanted, library);
      if (!found.ok) {
        return found;
      }
      deletions.push({ kind: command.kind, ...found.value, reason });
    }
    return { ok: true, value: deletions };
  }
  const to = findPlace(library.folders, command.to, command.create);
  if (!to.ok) {
    return to;
  }
  let origin: Record<string, unknown> = { kind: "copy" };
  if (command.kind === "move") {
    const from = findFolder(library.folders, command.from);
    if (!from.ok) {
      return from;
    }
    origin = { kind: "move", fromFolderId: from.value.id };
  }
  const changes: Record<string, unknown>[] = [];
  for (const wanted of command.papers) {
    const paperId = findPaperId(library, wanted);
    if (!paperId.ok) {
      return paperId;
    }
    changes.push({ ...origin, paperId: paperId.value, to: to.value, reason });
  }
  return { ok: true, value: changes };
}

export async function changeFolders(command: ChangeCommand, call: CallApp): Promise<CommandResult> {
  if (command.kind === "waiting") {
    const readText = (): Promise<string> => Promise.reject(new Error("waiting reads no files"));
    return runLibraryCommand({ command: { kind: "classify-pending" }, json: false, dataDir: undefined }, { call, readText });
  }
  const listed = await call("library:list-papers");
  if (!listed.ok) {
    return { ok: false, text: listed.message };
  }
  const library = readLibrary(listed.value);
  if (library === undefined) {
    return { ok: false, text: "Kowhai sent a paper list this command does not understand." };
  }
  const changes = changesFor(command, library);
  if (!changes.ok) {
    return { ok: false, text: changes.message };
  }
  const answer = await call("folders:propose", { changes: changes.value });
  if (!answer.ok) {
    return { ok: false, text: answer.message };
  }
  const reply = readChangesReply(answer.value);
  if (reply === undefined) {
    return { ok: false, text: "Kowhai sent an answer this command does not understand." };
  }
  if (!reply.ok) {
    return { ok: false, text: reply.message };
  }
  const asked = askedFor(command);
  const skipped = reply.skipped.map(({ index, reason }) => `  ${asked[index] ?? String(index)}: ${skipReasons.get(reason) ?? reason}`);
  const lines = [
    ...(reply.proposed === 0
      ? ["Nothing was asked for."]
      : [`Waiting: ${String(reply.proposed)}. Nothing has changed yet.`, "The person accepts or rejects in Kowhai: 任務, then 資料夾變更."]),
    ...(skipped.length === 0 ? [] : ["Left out:", ...skipped]),
  ];
  return { ok: reply.proposed > 0, text: lines.join("\n") };
}
