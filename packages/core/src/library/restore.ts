import * as Y from "yjs";
import { collection, collections, ok, transact, type Library } from "./store";
import type { Result } from "./types";

export interface RestoreCounts {
  readonly added: number;
  readonly removed: number;
  readonly changed: number;
}

const notePrefix = "note:";

function sameJson(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => sameJson(value, right[index]));
  }
  if (typeof left === "object" && typeof right === "object" && left !== null && right !== null && !Array.isArray(left) && !Array.isArray(right)) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    return leftKeys.length === rightKeys.length && leftKeys.every((key) => Object.hasOwn(right, key) && sameJson(Reflect.get(left, key), Reflect.get(right, key)));
  }
  return false;
}

function plain(value: unknown): unknown {
  return value instanceof Y.AbstractType ? value.toJSON() : value;
}

function copyValue(value: unknown): unknown {
  if (value instanceof Y.Array) {
    const copy = new Y.Array<unknown>();
    copy.push(value.toArray().map(copyValue));
    return copy;
  }
  if (value instanceof Y.Map) {
    const copy = new Y.Map<unknown>();
    for (const [key, item] of value.entries()) {
      copy.set(key, copyValue(item));
    }
    return copy;
  }
  return value;
}

function copyEntry(source: Y.Map<unknown>): Y.Map<unknown> {
  const copy = new Y.Map<unknown>();
  for (const [key, value] of source.entries()) {
    copy.set(key, copyValue(value));
  }
  return copy;
}

function updateEntry(target: Y.Map<unknown>, source: Y.Map<unknown>): boolean {
  let changed = false;
  for (const key of [...target.keys()]) {
    if (!source.has(key)) {
      target.delete(key);
      changed = true;
    }
  }
  for (const [key, value] of source.entries()) {
    const current = target.get(key);
    if (sameJson(plain(current), plain(value)) && current instanceof Y.AbstractType === value instanceof Y.AbstractType) {
      continue;
    }
    changed = true;
    if (value instanceof Y.Array && current instanceof Y.Array) {
      current.delete(0, current.length);
      current.push(value.toArray().map(copyValue));
    } else {
      target.set(key, copyValue(value));
    }
  }
  return changed;
}

function noteNames(doc: Y.Doc): string[] {
  return [...doc.share.keys()].filter((name) => name.startsWith(notePrefix));
}

function restoreNote(target: Y.XmlFragment, source: Y.XmlFragment | undefined): boolean {
  const wanted = (source?.toArray() ?? []).filter((node): node is Y.XmlText | Y.XmlElement => !(node instanceof Y.XmlHook));
  if (sameJson(target.toJSON(), source?.toJSON() ?? "")) {
    return false;
  }
  if (target.length > 0) {
    target.delete(0, target.length);
  }
  if (wanted.length > 0) {
    target.insert(0, wanted.map((node) => node.clone()));
  }
  return true;
}

export function restoreLibrary(library: Library, version: Library): Result<RestoreCounts> {
  let added = 0;
  let removed = 0;
  let changed = 0;
  transact(library, () => {
    for (const name of collections) {
      const target = collection(library, name);
      const source = collection(version, name);
      for (const key of [...target.keys()]) {
        if (!(source.get(key) instanceof Y.Map)) {
          target.delete(key);
          removed += 1;
        }
      }
      for (const [key, value] of source.entries()) {
        if (!(value instanceof Y.Map)) {
          continue;
        }
        const current = target.get(key);
        if (current instanceof Y.Map) {
          changed += updateEntry(current, value) ? 1 : 0;
        } else {
          target.set(key, copyEntry(value));
          added += 1;
        }
      }
    }
    const names = new Set([...noteNames(library.doc), ...noteNames(version.doc)]);
    for (const name of names) {
      const source = version.doc.share.has(name) ? version.doc.getXmlFragment(name) : undefined;
      changed += restoreNote(library.doc.getXmlFragment(name), source) ? 1 : 0;
    }
  });
  return ok({ added, removed, changed });
}
