import {
  addToPaperCollection,
  createPaperCollection,
  removeFromPaperCollection,
  removePaperCollection,
  renamePaperCollection,
  type LibraryError,
  type PaperCollection,
  type Result,
} from "@kowhai/core";
import { collectionChannel, parseCollectionAction, type CollectionAction, type CollectionOutcome } from "../shared/collections-api";
import type { LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";

function message(error: LibraryError, action: CollectionAction): string {
  switch (error) {
    case "name-taken":
      return `這一層已經有叫「${"name" in action ? action.name.trim() : ""}」的資料夾`;
    case "invalid-input":
      return "資料夾名稱要有 1 到 100 個字";
    case "collection-not-found":
      return "找不到這個資料夾，可能已經在另一台電腦刪掉了";
    case "paper-not-found":
      return "找不到這篇論文，可能已經在另一台電腦刪掉了";
    default:
      return "沒辦法改這個資料夾";
  }
}

function run(host: LibraryHost, action: CollectionAction): Result<PaperCollection> {
  switch (action.kind) {
    case "create":
      return createPaperCollection(host.library, host.owner().id, action.name, action.parentId);
    case "rename":
      return renamePaperCollection(host.library, action.id, action.name);
    case "remove":
      return removePaperCollection(host.library, action.id);
    case "add":
      return addToPaperCollection(host.library, action.id, action.paperIds);
    case "take-out":
      return removeFromPaperCollection(host.library, action.id, action.paperIds);
  }
}

export function changeCollection(host: LibraryHost, action: CollectionAction): CollectionOutcome {
  const result = run(host, action);
  return result.ok ? { ok: true, id: result.value.id } : { ok: false, message: message(result.error, action) };
}

export const collectionCall: LibraryCall<CollectionAction, CollectionOutcome> = {
  channel: collectionChannel,
  parse: parseCollectionAction,
  run: changeCollection,
};
