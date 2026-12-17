import * as fs from "node:fs";
import { mkdir, readdir, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import git from "isomorphic-git";

export interface CommitOptions {
  readonly dir: string;
  readonly files: ReadonlyMap<string, string>;
  readonly message: string;
  readonly authorName: string;
  readonly timestamp: number;
}

export type CommitResult = { readonly committed: true; readonly oid: string } | { readonly committed: false; readonly oid: string | undefined };

const authorEmail = "kowhai@localhost";

function isSafePath(path: string): boolean {
  if (path === "" || path.startsWith("/") || path.includes("\\") || path.includes("\0")) {
    return false;
  }
  return path.split("/").every((part) => part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git");
}

async function listFiles(root: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(join(root, prefix), { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (prefix === "" && entry.name === ".git") {
      continue;
    }
    const path = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...(await listFiles(root, path)));
    } else {
      files.push(path);
    }
  }
  return files;
}

async function removeEmptyFolders(root: string, prefix = ""): Promise<boolean> {
  const entries = await readdir(join(root, prefix), { withFileTypes: true });
  let empty = true;
  for (const entry of entries) {
    if (prefix === "" && entry.name === ".git") {
      empty = false;
      continue;
    }
    const path = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory() && (await removeEmptyFolders(root, path))) {
      await rmdir(join(root, path));
    } else {
      empty = false;
    }
  }
  return empty;
}

async function headOid(dir: string): Promise<string | undefined> {
  try {
    return await git.resolveRef({ fs, dir, ref: "HEAD" });
  } catch {
    return undefined;
  }
}

async function sameContent(path: string, text: string): Promise<boolean> {
  try {
    return (await readFile(path, "utf8")) === text;
  } catch {
    return false;
  }
}

export async function writeFolder(dir: string, files: ReadonlyMap<string, string>): Promise<void> {
  for (const path of files.keys()) {
    if (!isSafePath(path)) {
      throw new Error(`Refusing to write outside the export folder: ${path}`);
    }
  }
  await mkdir(dir, { recursive: true });
  for (const path of await listFiles(dir)) {
    if (!files.has(path)) {
      await rm(join(dir, path), { force: true });
    }
  }
  for (const [path, text] of files) {
    const target = join(dir, ...path.split("/"));
    if (!(await sameContent(target, text))) {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, text, "utf8");
    }
  }
  await removeEmptyFolders(dir);
}

export async function commitFolder(options: CommitOptions): Promise<CommitResult> {
  const { dir } = options;
  await mkdir(dir, { recursive: true });
  if (!fs.existsSync(join(dir, ".git"))) {
    await git.init({ fs, dir, defaultBranch: "main" });
  }
  await writeFolder(dir, options.files);
  const head = await headOid(dir);
  let changed = false;
  for (const [filepath, inHead, inWorkdir, inStage] of await git.statusMatrix({ fs, dir })) {
    if (inHead === 1 && inWorkdir === 1 && inStage === 1) {
      continue;
    }
    changed = true;
    if (inWorkdir === 0) {
      await git.remove({ fs, dir, filepath });
    } else {
      await git.add({ fs, dir, filepath });
    }
  }
  if (!changed && head !== undefined) {
    return { committed: false, oid: head };
  }
  const author = { name: options.authorName, email: authorEmail, timestamp: options.timestamp, timezoneOffset: 0 };
  const oid = await git.commit({ fs, dir, message: options.message, author, committer: author });
  return { committed: true, oid };
}

export async function folderLog(dir: string): Promise<{ readonly oid: string; readonly message: string; readonly timestamp: number }[]> {
  if ((await headOid(dir)) === undefined) {
    return [];
  }
  const commits = await git.log({ fs, dir });
  return commits.map((entry) => ({ oid: entry.oid, message: entry.commit.message, timestamp: entry.commit.author.timestamp }));
}
