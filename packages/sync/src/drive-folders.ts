import { RemoteStoreError } from "./remote-store";

export interface PaperPlace {
  readonly paperId: string;
  readonly sha256: string;
  readonly name: string;
}

export interface CollectionPlace {
  readonly collectionId: string;
  readonly name: string;
  readonly parentId: string | undefined;
  readonly paperIds: readonly string[];
}

export interface ArrangeReport {
  readonly changed: number;
  readonly waiting: number;
  readonly problem: string | undefined;
}

export interface DriveItem {
  readonly id: string;
  readonly name: string;
  readonly parents: readonly string[];
  readonly appProperties: Readonly<Record<string, string>>;
}

export interface DriveItemChange {
  readonly name?: string | undefined;
  readonly move?: { readonly from: string; readonly to: string } | undefined;
  readonly appProperties: Readonly<Record<string, string>>;
}

export interface DriveFolderAccess {
  rootFolder(): Promise<string>;
  listFolders(): Promise<readonly DriveItem[]>;
  createFolder(name: string, parent: string, appProperties: Readonly<Record<string, string>>): Promise<DriveItem>;
  isThere(id: string): Promise<boolean>;
  change(item: DriveItem, change: DriveItemChange): Promise<DriveItem>;
}

export const arrangeLimit = 40;
export const sha256Property = "kowhaiSha256";

const syncFolder = "_sync";
const papersFolder = "papers";
export const placedAsProperty = "kowhaiPlacedAs";
export const paperIdProperty = "kowhaiPaperId";
export const roleProperty = "kowhaiRole";

type Task =
  | { readonly kind: "device"; readonly file: DriveItem }
  | { readonly kind: "paper"; readonly file: DriveItem; readonly place: PaperPlace };

export class DriveFolders {
  readonly #drive: DriveFolderAccess;
  readonly #unlisted = new Map<string, DriveItem>();
  readonly #refused = new Set<string>();

  constructor(drive: DriveFolderAccess) {
    this.#drive = drive;
  }

  async arrange(
    deviceFiles: readonly DriveItem[],
    paperFiles: readonly DriveItem[],
    places: readonly PaperPlace[],
  ): Promise<ArrangeReport> {
    const tasks = this.#tasks(deviceFiles, paperFiles, places);
    let changed = 0;
    let refused = 0;
    let problem: string | undefined;
    if (tasks.length === 0) {
      return { changed, waiting: 0, problem };
    }
    try {
      const root = await this.#drive.rootFolder();
      const folders = await this.#folders();
      for (const task of tasks.slice(0, arrangeLimit)) {
        try {
          await this.#place(task, root, folders);
          changed += 1;
        } catch (error) {
          if (!isAboutOneFile(error)) {
            throw error;
          }
          problem ??= error.message;
          refused += 1;
          this.#refused.add(refusalKey(task));
        }
      }
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
    return { changed, waiting: tasks.length - changed - refused, problem };
  }

  #tasks(deviceFiles: readonly DriveItem[], paperFiles: readonly DriveItem[], places: readonly PaperPlace[]): Task[] {
    const placeOf = new Map<string, PaperPlace>();
    for (const place of places) {
      if (!placeOf.has(place.sha256)) {
        placeOf.set(place.sha256, place);
      }
    }
    const tasks: Task[] = [];
    for (const file of deviceFiles) {
      if (file.appProperties[placedAsProperty] === undefined) {
        tasks.push({ kind: "device", file });
      }
    }
    for (const file of paperFiles) {
      const place = placeOf.get(file.appProperties[sha256Property] ?? "");
      if (place !== undefined && file.appProperties[placedAsProperty] !== place.name) {
        tasks.push({ kind: "paper", file, place });
      }
    }
    return tasks.filter((task) => !this.#refused.has(refusalKey(task)));
  }

  async #folders(): Promise<DriveItem[]> {
    const listed = [...(await this.#drive.listFolders())].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const folder of listed) {
      this.#unlisted.delete(folder.id);
    }
    for (const id of [...this.#unlisted.keys()]) {
      if (!(await this.#drive.isThere(id))) {
        this.#unlisted.delete(id);
      }
    }
    return [...listed, ...this.#unlisted.values()];
  }

  async #place(task: Task, root: string, folders: DriveItem[]): Promise<void> {
    const { file } = task;
    const from = file.parents[0];
    const isOurs = from !== undefined && (from === root || folders.some((folder) => folder.id === from));
    if (task.kind === "device") {
      const to = isOurs ? (await this.#roleFolder(syncFolder, root, folders)).id : undefined;
      await this.#drive.change(file, { move: moveTo(from, to), appProperties: { [placedAsProperty]: syncFolder } });
      return;
    }
    const { place } = task;
    const to = isOurs ? (await this.#paperFolder(place, root, folders)).id : undefined;
    const given = file.appProperties[placedAsProperty] ?? file.appProperties[sha256Property] ?? "";
    await this.#drive.change(file, {
      name: file.name === `${given}.pdf` ? `${place.name}.pdf` : undefined,
      move: moveTo(from, to),
      appProperties: { [placedAsProperty]: place.name },
    });
  }

  async #roleFolder(role: string, root: string, folders: DriveItem[]): Promise<DriveItem> {
    return (
      folders.find((folder) => folder.appProperties[roleProperty] === role) ??
      (await this.#create(role, root, { [roleProperty]: role }, folders))
    );
  }

  async #paperFolder(place: PaperPlace, root: string, folders: DriveItem[]): Promise<DriveItem> {
    const index = folders.findIndex((folder) => folder.appProperties[paperIdProperty] === place.paperId);
    const found = folders[index];
    if (found === undefined) {
      const parent = await this.#roleFolder(papersFolder, root, folders);
      return this.#create(place.name, parent.id, { [paperIdProperty]: place.paperId, [placedAsProperty]: place.name }, folders);
    }
    const given = found.appProperties[placedAsProperty];
    if (given === place.name) {
      return found;
    }
    const renamed = await this.#drive.change(found, {
      name: found.name === given ? place.name : undefined,
      appProperties: { [placedAsProperty]: place.name },
    });
    folders[index] = renamed;
    if (this.#unlisted.has(renamed.id)) {
      this.#unlisted.set(renamed.id, renamed);
    }
    return renamed;
  }

  async #create(
    name: string,
    parent: string,
    appProperties: Readonly<Record<string, string>>,
    folders: DriveItem[],
  ): Promise<DriveItem> {
    const created = await this.#drive.createFolder(name, parent, appProperties);
    this.#unlisted.set(created.id, created);
    folders.push(created);
    return created;
  }
}

function moveTo(from: string | undefined, to: string | undefined): DriveItemChange["move"] {
  return from === undefined || to === undefined || from === to ? undefined : { from, to };
}

function refusalKey(task: Task): string {
  return task.kind === "device" ? task.file.id : `${task.file.id}@${task.place.name}`;
}

export function isAboutOneFile(error: unknown): error is RemoteStoreError {
  return error instanceof RemoteStoreError && error.status !== undefined && error.status !== 401 && !error.retryable;
}
