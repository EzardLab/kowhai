import { isAboutOneFile, placedAsProperty, paperIdProperty, roleProperty, sha256Property } from "./drive-folders";
import type { ArrangeReport, CollectionPlace, DriveItem, DriveItemChange, PaperPlace } from "./drive-folders";
import { sha256Of } from "./paper-files";

export interface DriveCollectionAccess {
  rootFolder(): Promise<string>;
  listItems(): Promise<readonly DriveItem[]>;
  createFolder(name: string, parent: string, appProperties: Readonly<Record<string, string>>): Promise<DriveItem>;
  createShortcut(name: string, parent: string, targetId: string, appProperties: Readonly<Record<string, string>>): Promise<DriveItem>;
  isThere(id: string): Promise<boolean>;
  change(item: DriveItem, change: DriveItemChange): Promise<DriveItem>;
  trashShortcut(item: DriveItem): Promise<void>;
}

const collectionsFolder = "collections";
const collectionIdProperty = "kowhaiCollectionId";
const targetProperty = "kowhaiTarget";

interface WantedItem {
  readonly key: string;
  readonly name: string;
  readonly parentKey: string | undefined;
  readonly targetId: string | undefined;
  readonly appProperties: Readonly<Record<string, string>>;
}

interface Step {
  readonly refusalKey: string;
  readonly run: () => Promise<"done" | "blocked">;
}

interface Tree {
  readonly byKey: Map<string, DriveItem>;
  readonly ourFolders: Set<string>;
  readonly spareShortcuts: readonly DriveItem[];
  holder: DriveItem | undefined;
}

export class DriveCollections {
  readonly #drive: DriveCollectionAccess;
  readonly #unlisted = new Map<string, DriveItem>();
  readonly #refused = new Set<string>();
  #settled: string | undefined;

  constructor(drive: DriveCollectionAccess) {
    this.#drive = drive;
  }

  async arrange(
    collections: readonly CollectionPlace[],
    places: readonly PaperPlace[],
    paperFiles: readonly DriveItem[],
    limit: number,
  ): Promise<ArrangeReport> {
    const wanted = wantedItems(collections, places, paperFiles);
    const signature = JSON.stringify(wanted);
    if (signature === this.#settled) {
      return { changed: 0, waiting: 0, problem: undefined };
    }
    let steps: readonly Step[] = [];
    let changed = 0;
    let passedOver = 0;
    let problem: string | undefined;
    try {
      const tree = treeOf(await this.#items());
      steps = this.#steps(wanted, tree);
      for (const step of steps.slice(0, limit)) {
        try {
          if ((await step.run()) === "done") {
            changed += 1;
          } else {
            passedOver += 1;
          }
        } catch (error) {
          if (!isAboutOneFile(error)) {
            throw error;
          }
          problem ??= error.message;
          passedOver += 1;
          this.#refused.add(step.refusalKey);
        }
      }
      if (changed + passedOver === steps.length) {
        this.#settled = signature;
      }
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
    return { changed, waiting: steps.length - changed - passedOver, problem };
  }

  #steps(wanted: readonly WantedItem[], tree: Tree): Step[] {
    const keys = new Set(wanted.map((item) => item.key));
    const unwanted = [...tree.byKey].filter(([key, item]) => isShortcut(item) && !keys.has(key)).map(([, item]) => item);
    const steps: Step[] = [];
    for (const item of wanted) {
      const found = tree.byKey.get(item.key);
      if (found === undefined || changeFor(found, item, tree) !== undefined) {
        steps.push({ refusalKey: `${item.key}@${item.name}`, run: () => this.#put(item, tree) });
      }
    }
    for (const item of [...unwanted, ...tree.spareShortcuts]) {
      steps.push({
        refusalKey: `trash@${item.id}`,
        run: async () => {
          await this.#drive.trashShortcut(item);
          this.#unlisted.delete(item.id);
          return "done";
        },
      });
    }
    return steps.filter((step) => !this.#refused.has(step.refusalKey));
  }

  async #put(item: WantedItem, tree: Tree): Promise<"done" | "blocked"> {
    const parent = item.parentKey === undefined ? await this.#holder(tree) : tree.byKey.get(item.parentKey);
    if (parent === undefined) {
      return "blocked";
    }
    const found = tree.byKey.get(item.key);
    if (found === undefined) {
      const appProperties = { ...item.appProperties, [placedAsProperty]: nameMark(item.name) };
      const created =
        item.targetId === undefined
          ? await this.#drive.createFolder(item.name, parent.id, appProperties)
          : await this.#drive.createShortcut(item.name, parent.id, item.targetId, appProperties);
      this.#unlisted.set(created.id, created);
      tree.byKey.set(item.key, created);
      if (item.targetId === undefined) {
        tree.ourFolders.add(created.id);
      }
      return "done";
    }
    const change = changeFor(found, item, tree);
    if (change !== undefined) {
      const changed = await this.#drive.change(found, change);
      tree.byKey.set(item.key, changed);
      if (this.#unlisted.has(changed.id)) {
        this.#unlisted.set(changed.id, changed);
      }
    }
    return "done";
  }

  async #holder(tree: Tree): Promise<DriveItem> {
    if (tree.holder === undefined) {
      const root = await this.#drive.rootFolder();
      const created = await this.#drive.createFolder(collectionsFolder, root, { [roleProperty]: collectionsFolder });
      this.#unlisted.set(created.id, created);
      tree.ourFolders.add(created.id);
      tree.holder = created;
    }
    return tree.holder;
  }

  async #items(): Promise<DriveItem[]> {
    const listed = await this.#drive.listItems();
    for (const item of listed) {
      this.#unlisted.delete(item.id);
    }
    for (const id of [...this.#unlisted.keys()]) {
      if (!(await this.#drive.isThere(id))) {
        this.#unlisted.delete(id);
      }
    }
    return [...listed, ...this.#unlisted.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
}

function wantedItems(
  collections: readonly CollectionPlace[],
  places: readonly PaperPlace[],
  paperFiles: readonly DriveItem[],
): WantedItem[] {
  const fileOf = new Map<string, string>();
  for (const file of paperFiles) {
    const sha256 = file.appProperties[sha256Property];
    const known = sha256 === undefined ? undefined : fileOf.get(sha256);
    if (sha256 !== undefined && (known === undefined || file.id < known)) {
      fileOf.set(sha256, file.id);
    }
  }
  const placeOf = new Map(places.map((place) => [place.paperId, place]));
  const ordered = parentsFirst(collections);
  const folders = ordered.map(({ collectionId, name, parentId }) => ({
    key: folderKey(collectionId),
    name,
    parentKey: parentId === undefined ? undefined : folderKey(parentId),
    targetId: undefined,
    appProperties: { [collectionIdProperty]: collectionId },
  }));
  const shortcuts = ordered.flatMap(({ collectionId, paperIds }) =>
    paperIds.flatMap((paperId) => {
      const place = placeOf.get(paperId);
      const targetId = place === undefined ? undefined : fileOf.get(place.sha256);
      if (place === undefined || targetId === undefined) {
        return [];
      }
      return [
        {
          key: shortcutKey(collectionId, paperId, targetId),
          name: `${place.name}.pdf`,
          parentKey: folderKey(collectionId),
          targetId,
          appProperties: { [collectionIdProperty]: collectionId, [paperIdProperty]: paperId, [targetProperty]: targetId },
        },
      ];
    }),
  );
  return [...folders, ...shortcuts];
}

function parentsFirst(collections: readonly CollectionPlace[]): CollectionPlace[] {
  const known = new Set(collections.map((each) => each.collectionId));
  const rooted = collections.map((each) => (each.parentId !== undefined && known.has(each.parentId) ? each : { ...each, parentId: undefined }));
  const ordered = rooted.filter((each) => each.parentId === undefined);
  for (const parent of ordered) {
    ordered.push(...rooted.filter((each) => each.parentId === parent.collectionId));
  }
  return ordered;
}

function treeOf(items: readonly DriveItem[]): Tree {
  const byKey = new Map<string, DriveItem>();
  const ourFolders = new Set<string>();
  const spareShortcuts: DriveItem[] = [];
  let holder: DriveItem | undefined;
  for (const item of items) {
    if (!isShortcut(item)) {
      ourFolders.add(item.id);
    }
    if (item.appProperties[roleProperty] === collectionsFolder) {
      holder ??= item;
      continue;
    }
    const key = keyOf(item);
    if (key === undefined) {
      continue;
    }
    if (!byKey.has(key)) {
      byKey.set(key, item);
    } else if (isShortcut(item)) {
      spareShortcuts.push(item);
    }
  }
  return { byKey, ourFolders, spareShortcuts, holder };
}

function changeFor(found: DriveItem, wanted: WantedItem, tree: Tree): DriveItemChange | undefined {
  const parent = wanted.parentKey === undefined ? tree.holder : tree.byKey.get(wanted.parentKey);
  const from = found.parents[0];
  const misplaced = from !== undefined && tree.ourFolders.has(from) && from !== parent?.id;
  const given = found.appProperties[placedAsProperty];
  const mark = nameMark(wanted.name);
  if (!misplaced && given === mark) {
    return undefined;
  }
  return {
    name: given !== mark && nameMark(found.name) === given ? wanted.name : undefined,
    move: misplaced && parent !== undefined ? { from, to: parent.id } : undefined,
    appProperties: { [placedAsProperty]: mark },
  };
}

function keyOf(item: DriveItem): string | undefined {
  const collectionId = item.appProperties[collectionIdProperty];
  if (collectionId === undefined) {
    return undefined;
  }
  const paperId = item.appProperties[paperIdProperty];
  return paperId === undefined ? folderKey(collectionId) : shortcutKey(collectionId, paperId, item.appProperties[targetProperty] ?? "");
}

function isShortcut(item: DriveItem): boolean {
  return item.appProperties[targetProperty] !== undefined;
}

function folderKey(collectionId: string): string {
  return JSON.stringify([collectionId]);
}

function shortcutKey(collectionId: string, paperId: string, targetId: string): string {
  return JSON.stringify([collectionId, paperId, targetId]);
}

function nameMark(name: string): string {
  return sha256Of(new TextEncoder().encode(name)).slice(0, 32);
}
