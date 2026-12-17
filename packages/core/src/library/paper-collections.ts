import type * as Y from "yjs";
import { requireMember } from "./members";
import { requirePaper } from "./papers";
import { paperCollectionFieldsSchema } from "./schemas";
import {
  byTimeThenId,
  check,
  collectedPaperIds,
  collectedPaperKey,
  collection,
  entry,
  fail,
  insertEntry,
  ok,
  transact,
  type Library,
} from "./store";
import type { PaperCollection, Result } from "./types";

const nameSchema = paperCollectionFieldsSchema.pick({ name: true });

export function getPaperCollection(library: Library, id: string): PaperCollection | undefined {
  const stored = entry(library, "paperCollections", id);
  const parsed = paperCollectionFieldsSchema.safeParse(stored?.toJSON());
  if (stored === undefined || !parsed.success) {
    return undefined;
  }
  const paperIds = collectedPaperIds(stored).filter((paperId) => entry(library, "papers", paperId) !== undefined);
  return { ...parsed.data, paperIds: paperIds.sort() };
}

export function listPaperCollections(library: Library): PaperCollection[] {
  return [...collection(library, "paperCollections").keys()]
    .map((id) => getPaperCollection(library, id))
    .filter((found) => found !== undefined)
    .sort(byTimeThenId((found) => found.createdAt));
}

function checkName(library: Library, name: string, ownId?: string): Result<string> {
  const checked = check(nameSchema, { name });
  if (!checked.ok) {
    return checked;
  }
  const wanted = checked.value.name.toLowerCase();
  const taken = listPaperCollections(library).some((other) => other.id !== ownId && other.name.toLowerCase() === wanted);
  return taken ? fail("name-taken", `There is already a collection named ${checked.value.name}`) : ok(checked.value.name);
}

function requirePaperCollection(library: Library, id: string): Result<PaperCollection> {
  const found = getPaperCollection(library, id);
  return found === undefined ? fail("collection-not-found", `No collection ${id}`) : ok(found);
}

function change(library: Library, id: string, apply: (target: Y.Map<unknown>) => void): Result<PaperCollection> {
  const target = entry(library, "paperCollections", id);
  if (target === undefined) {
    return fail("collection-not-found", `No collection ${id}`);
  }
  transact(library, () => {
    apply(target);
  });
  return requirePaperCollection(library, id);
}

export function createPaperCollection(library: Library, by: string, name: string): Result<PaperCollection> {
  const member = requireMember(library, by);
  if (!member.ok) {
    return member;
  }
  const checkedName = checkName(library, name);
  if (!checkedName.ok) {
    return checkedName;
  }
  const checked = check(paperCollectionFieldsSchema, { id: library.newId(), name: checkedName.value, createdBy: by, createdAt: library.now() });
  if (!checked.ok) {
    return checked;
  }
  const created = checked.value;
  transact(library, () => {
    insertEntry(library, "paperCollections", created.id, created);
  });
  return ok({ ...created, paperIds: [] });
}

export function renamePaperCollection(library: Library, id: string, name: string): Result<PaperCollection> {
  const current = requirePaperCollection(library, id);
  if (!current.ok) {
    return current;
  }
  const checkedName = checkName(library, name, id);
  if (!checkedName.ok) {
    return checkedName;
  }
  return change(library, id, (target) => {
    if (target.get("name") !== checkedName.value) {
      target.set("name", checkedName.value);
    }
  });
}

export function removePaperCollection(library: Library, id: string): Result<PaperCollection> {
  const current = requirePaperCollection(library, id);
  if (current.ok) {
    transact(library, () => {
      collection(library, "paperCollections").delete(id);
    });
  }
  return current;
}

export function addToPaperCollection(library: Library, id: string, paperIds: readonly string[]): Result<PaperCollection> {
  const current = requirePaperCollection(library, id);
  if (!current.ok) {
    return current;
  }
  for (const paperId of paperIds) {
    const paper = requirePaper(library, paperId);
    if (!paper.ok) {
      return paper;
    }
  }
  return change(library, id, (target) => {
    for (const key of paperIds.map(collectedPaperKey)) {
      if (!target.has(key)) {
        target.set(key, true);
      }
    }
  });
}

export function removeFromPaperCollection(library: Library, id: string, paperIds: readonly string[]): Result<PaperCollection> {
  const current = requirePaperCollection(library, id);
  if (!current.ok) {
    return current;
  }
  return change(library, id, (target) => {
    for (const paperId of paperIds) {
      target.delete(collectedPaperKey(paperId));
    }
  });
}
