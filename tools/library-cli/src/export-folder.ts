import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { listMembers, listPapers, openLibrary, type Library } from "@kowhai/core";
import { decodeDeviceFile, deviceIdFromFileName } from "@kowhai/sync";
import { checkExportFolder, commitFolder, exportLibrary, folderLog, manifestFile } from "@kowhai/versions";
import * as Y from "yjs";

export interface CommandOutput {
  readonly ok: boolean;
  readonly text: string;
}

export interface SyncFolderLibrary {
  readonly library: Library;
  readonly devices: readonly string[];
  readonly skipped: readonly string[];
}

function readOnly(): never {
  throw new Error("library-cli reads the sync folder without changing it");
}

async function entriesOf(folder: string): Promise<string[] | undefined> {
  try {
    return (await readdir(folder)).sort();
  } catch {
    return undefined;
  }
}

export async function readExportFolder(folder: string, prefix = ""): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const entries = await readdir(join(folder, prefix), { withFileTypes: true });
  for (const entry of entries) {
    if (prefix === "" && entry.name === ".git") {
      continue;
    }
    const path = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      for (const [inner, text] of await readExportFolder(folder, path)) {
        files.set(inner, text);
      }
    } else {
      files.set(path, await readFile(join(folder, ...path.split("/")), "utf8"));
    }
  }
  return files;
}

export async function readSyncFolder(folder: string): Promise<SyncFolderLibrary> {
  const doc = new Y.Doc();
  const devices: string[] = [];
  const skipped: string[] = [];
  for (const name of (await entriesOf(folder)) ?? []) {
    const deviceId = deviceIdFromFileName(name);
    if (deviceId === undefined) {
      continue;
    }
    const update = decodeDeviceFile(new Uint8Array(await readFile(join(folder, name))));
    if (update === undefined) {
      skipped.push(name);
      continue;
    }
    try {
      Y.applyUpdate(doc, update);
      devices.push(deviceId);
    } catch {
      skipped.push(name);
    }
  }
  return { library: openLibrary(doc, { now: readOnly, newId: readOnly }), devices, skipped };
}

export async function exportCheck(folder: string): Promise<CommandOutput> {
  if ((await entriesOf(folder)) === undefined) {
    return { ok: false, text: `${folder}: no such folder` };
  }
  const files = await readExportFolder(folder);
  const checked = checkExportFolder(files);
  const papers = [...files.keys()].filter((path) => path.startsWith("papers/") && path.endsWith("/metadata.json")).length;
  const commits = await folderLog(folder);
  const lines = [`${folder}: ${checked.ok ? "passes the export format check" : "does not pass the export format check"}`, `files: ${String(files.size)}`, `papers: ${String(papers)}`];
  if (commits.length === 0) {
    lines.push("git commits: none");
  } else {
    const newest = commits[0];
    lines.push(`git commits: ${String(commits.length)}`);
    if (newest !== undefined) {
      lines.push(`newest commit: ${newest.oid.slice(0, 7)} ${newest.message.split("\n")[0] ?? ""} (${new Date(newest.timestamp * 1000).toISOString()})`);
    }
  }
  if (!checked.ok) {
    lines.push(`problems: ${String(checked.problems.length)}`);
    for (const problem of checked.problems) {
      lines.push(`  ${problem}`);
    }
  }
  return { ok: checked.ok, text: lines.join("\n") };
}

export interface ExportCommandOptions {
  readonly syncFolder: string;
  readonly outFolder: string;
  readonly memberId?: string;
  readonly now: Date;
}

export async function exportFromSyncFolder(options: ExportCommandOptions): Promise<CommandOutput> {
  const { syncFolder, outFolder } = options;
  if ((await entriesOf(syncFolder)) === undefined) {
    return { ok: false, text: `${syncFolder}: no such folder` };
  }
  const outEntries = await entriesOf(outFolder);
  if (outEntries !== undefined && outEntries.length > 0 && !outEntries.includes(manifestFile)) {
    return { ok: false, text: `${outFolder} already holds other files. Choose an empty folder or one library-cli exported before.` };
  }
  const { library, devices, skipped } = await readSyncFolder(syncFolder);
  if (devices.length === 0) {
    return { ok: false, text: `${syncFolder}: no device files to read` };
  }
  const members = listMembers(library);
  const member = options.memberId === undefined ? (members.length === 1 ? members[0] : undefined) : members.find((entry) => entry.id === options.memberId);
  if (member === undefined) {
    const known = members.map((entry) => entry.id).join(", ") || "none";
    const reason = options.memberId === undefined ? "Pick the member to export as with --as <member id>." : `No member ${options.memberId}.`;
    return { ok: false, text: `${reason} Members: ${known}` };
  }
  const files = exportLibrary(library, { viewerId: member.id });
  const checked = checkExportFolder(files);
  if (!checked.ok) {
    return { ok: false, text: [`The export did not pass the format check:`, ...checked.problems.map((problem) => `  ${problem}`)].join("\n") };
  }
  const commit = await commitFolder({
    dir: outFolder,
    files,
    message: `Export from Kowhai\n\n${options.now.toISOString()}\n`,
    authorName: member.name,
    timestamp: Math.floor(options.now.getTime() / 1000),
  });
  const lines = [
    `exported ${String(listPapers(library).length)} papers as ${member.name} (${member.id}) to ${outFolder}`,
    `devices read: ${String(devices.length)}`,
    `files: ${String(files.size)}`,
    commit.committed ? `committed: ${commit.oid.slice(0, 7)}` : `unchanged since commit ${commit.oid?.slice(0, 7) ?? "none"}`,
  ];
  for (const name of skipped) {
    lines.push(`  skipped (not a device file): ${name}`);
  }
  return { ok: true, text: lines.join("\n") };
}
