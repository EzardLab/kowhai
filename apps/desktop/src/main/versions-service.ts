import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { listPapers, restoreLibrary, type Library, type Member } from "@kowhai/core";
import { checkExportFolder, commitFolder, exportLibrary, manifestFile, VersionHistory, type VersionInfo } from "@kowhai/versions";
import type { ExportOutcome, RestoreOutcome, VersionSummary } from "../shared/versions";

export interface VersionsHost {
  readonly library: Library;
  readonly owner: () => Member;
}

export interface VersionsServiceOptions {
  readonly host: VersionsHost;
  readonly dir: string;
  readonly now?: () => Date;
  readonly onChanged?: () => void;
}

export const exportFolderName = "kowhai-library";

function summary(version: VersionInfo): VersionSummary {
  return {
    id: version.id,
    createdAt: version.createdAt,
    reason: version.reason,
    ...(version.label === undefined ? {} : { label: version.label }),
    counts: version.counts,
  };
}

function versionId(now: Date): string {
  return `${now.toISOString().replace(/[-:.]/g, "").replace("T", "-").replace("Z", "")}-${randomUUID().slice(0, 8)}`;
}

async function isUsableExportFolder(folder: string): Promise<boolean> {
  try {
    const entries = await readdir(folder);
    return entries.length === 0 || entries.includes(manifestFile);
  } catch (error) {
    return error instanceof Error && Reflect.get(error, "code") === "ENOENT";
  }
}

export class VersionsService {
  readonly #host: VersionsHost;
  readonly #history: VersionHistory;
  readonly #now: () => Date;
  readonly #onChanged: () => void;

  constructor(options: VersionsServiceOptions) {
    this.#host = options.host;
    this.#onChanged = options.onChanged ?? (() => undefined);
    this.#now = options.now ?? (() => new Date());
    this.#history = new VersionHistory({ dir: options.dir, now: this.#now, newId: () => versionId(this.#now()) });
  }

  async list(): Promise<VersionSummary[]> {
    return (await this.#history.list()).map(summary);
  }

  async save(label: string): Promise<VersionSummary> {
    const owner = this.#host.owner();
    const trimmed = label.trim();
    const result = await this.#history.save(this.#host.library.doc, {
      reason: "manual",
      viewerId: owner.id,
      authorName: owner.name,
      ...(trimmed === "" ? {} : { label: trimmed.slice(0, 200) }),
    });
    return summary(result.saved ? result.version : result.latest);
  }

  async saveAuto(): Promise<boolean> {
    const owner = this.#host.owner();
    const result = await this.#history.save(this.#host.library.doc, { reason: "auto", viewerId: owner.id, authorName: owner.name });
    if (result.saved) {
      this.#onChanged();
    }
    return result.saved;
  }

  async restore(id: string): Promise<RestoreOutcome> {
    let version: Library;
    try {
      version = await this.#history.open(id);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : `No version ${id}` };
    }
    const owner = this.#host.owner();
    const backup = await this.#history.save(this.#host.library.doc, { reason: "before-restore", viewerId: owner.id, authorName: owner.name });
    const restored = restoreLibrary(this.#host.library, version);
    if (!restored.ok) {
      return { ok: false, message: restored.message };
    }
    return { ok: true, restored: id, backup: backup.saved ? backup.version.id : backup.latest.id, ...restored.value };
  }

  async exportTo(parent: string): Promise<ExportOutcome> {
    const folder = join(parent, exportFolderName);
    if (!(await isUsableExportFolder(folder))) {
      return { ok: false, cancelled: false, message: `${folder} already holds other files. Choose another folder.` };
    }
    const owner = this.#host.owner();
    const files = exportLibrary(this.#host.library, { viewerId: owner.id });
    const checked = checkExportFolder(files);
    if (!checked.ok) {
      return { ok: false, cancelled: false, message: `The export did not pass the format check: ${checked.problems.join("; ")}` };
    }
    const now = this.#now();
    const commit = await commitFolder({
      dir: folder,
      files,
      message: `Export from Kowhai\n\n${now.toISOString()}\n`,
      authorName: owner.name,
      timestamp: Math.floor(now.getTime() / 1000),
    });
    return { ok: true, folder, files: files.size, papers: listPapers(this.#host.library).length, committed: commit.committed };
  }
}
