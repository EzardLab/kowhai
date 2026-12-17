import * as Y from "yjs";

export const notePrefix = "note:";

type Struct = Y.Item | Y.GC | Y.Skip;

type Lookup = (id: Y.ID) => Struct | undefined;

function structAt(structs: readonly Struct[] | undefined, clock: number): Struct | undefined {
  if (structs === undefined) {
    return undefined;
  }
  let low = 0;
  let high = structs.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const struct = structs[middle];
    if (struct === undefined) {
      return undefined;
    }
    if (clock < struct.id.clock) {
      high = middle - 1;
    } else if (clock >= struct.id.clock + struct.length) {
      low = middle + 1;
    } else {
      return struct;
    }
  }
  return undefined;
}

function byClient(structs: readonly Struct[]): Map<number, Struct[]> {
  const clients = new Map<number, Struct[]>();
  for (const struct of structs) {
    const list = clients.get(struct.id.client) ?? [];
    list.push(struct);
    clients.set(struct.id.client, list);
  }
  for (const list of clients.values()) {
    list.sort((a, b) => a.id.clock - b.id.clock);
  }
  return clients;
}

function rootKey(type: Y.AbstractType<unknown>): string | undefined {
  let current = type;
  for (;;) {
    const item = current._item;
    if (item === null) {
      break;
    }
    if (!(item.parent instanceof Y.AbstractType)) {
      return undefined;
    }
    current = item.parent;
  }
  const doc = current.doc;
  if (doc === null) {
    return undefined;
  }
  for (const [key, value] of doc.share) {
    if (value === current) {
      return key;
    }
  }
  return undefined;
}

class RootFinder {
  readonly #lookup: Lookup;
  readonly #seen = new Map<Struct, string | undefined>();

  constructor(lookup: Lookup) {
    this.#lookup = lookup;
  }

  ofId(id: Y.ID | null): string | undefined {
    if (id === null) {
      return undefined;
    }
    const struct = this.#lookup(id);
    return struct === undefined ? undefined : this.ofStruct(struct);
  }

  ofStruct(struct: Struct): string | undefined {
    if (!(struct instanceof Y.Item)) {
      return undefined;
    }
    if (this.#seen.has(struct)) {
      return this.#seen.get(struct);
    }
    this.#seen.set(struct, undefined);
    const root = this.#resolve(struct);
    this.#seen.set(struct, root);
    return root;
  }

  #resolve(item: Y.Item): string | undefined {
    const parent: unknown = item.parent;
    if (typeof parent === "string") {
      return parent;
    }
    if (parent instanceof Y.AbstractType) {
      return rootKey(parent);
    }
    if (parent instanceof Y.ID) {
      return this.ofId(parent);
    }
    return this.ofId(item.origin) ?? this.ofId(item.rightOrigin);
  }
}

function isNote(root: string | undefined): boolean {
  return root?.startsWith(notePrefix) === true;
}

export function isNoteOnlyEdit(doc: Y.Doc, update: Uint8Array): boolean {
  let decoded: ReturnType<typeof Y.decodeUpdate>;
  try {
    decoded = Y.decodeUpdate(update);
  } catch {
    return false;
  }
  const added = byClient(decoded.structs);
  const lookup: Lookup = (id) => structAt(added.get(id.client), id.clock) ?? structAt(doc.store.clients.get(id.client), id.clock);
  const roots = new RootFinder(lookup);
  for (const struct of decoded.structs) {
    if (struct instanceof Y.Item && !isNote(roots.ofStruct(struct))) {
      return false;
    }
  }
  for (const [client, ranges] of decoded.ds.clients) {
    for (const range of ranges) {
      let clock = range.clock;
      const end = range.clock + range.len;
      while (clock < end) {
        const struct = lookup(Y.createID(client, clock));
        if (struct === undefined) {
          return false;
        }
        if (struct instanceof Y.Item && !isNote(roots.ofStruct(struct))) {
          return false;
        }
        clock = struct.id.clock + struct.length;
      }
    }
  }
  return true;
}
