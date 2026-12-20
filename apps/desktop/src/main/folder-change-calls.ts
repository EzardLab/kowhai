import { checkRemovals, finishJob, getPaper, proposeCollectionSuggestions, proposeRemovals, startJob, type ProposedRemoval, type ProposedSuggestion, type SuggestionTarget } from "@kowhai/core";
import type { ProposedFolder } from "../shared/classify";
import { folderChangesChannel, parseFolderChanges, type FolderChange, type FolderChangesOutcome, type FolderDeletion, type FolderPlace } from "../shared/folder-changes";
import type { ClassifyHost } from "./classify-calls";
import type { LibraryCall } from "./library-calls";

function newTarget({ name, parentId }: ProposedFolder): SuggestionTarget {
  return { kind: "new", name, ...(parentId === undefined ? {} : { parentId }) };
}

function targetFor(place: FolderPlace): SuggestionTarget {
  return "folderId" in place ? { kind: "existing", collectionId: place.folderId } : newTarget(place.newFolder);
}

function isDeletion(change: FolderChange): change is FolderDeletion {
  return change.kind === "delete-paper" || change.kind === "delete-folder";
}

function removalFor(change: FolderDeletion): ProposedRemoval {
  const target = change.kind === "delete-paper" ? ({ kind: "paper", paperId: change.paperId } as const) : ({ kind: "collection", collectionId: change.folderId } as const);
  return { target, reason: change.reason };
}

function suggestionFor(change: Exclude<FolderChange, FolderDeletion>): ProposedSuggestion {
  switch (change.kind) {
    case "create":
      return { target: newTarget(change.newFolder), reason: change.reason };
    case "copy":
      return { paperId: change.paperId, target: targetFor(change.to), reason: change.reason };
    case "move":
      return { paperId: change.paperId, fromCollectionId: change.fromFolderId, target: targetFor(change.to), reason: change.reason };
  }
}

export function proposeFolderChanges({ library, owner }: ClassifyHost, changes: readonly FolderChange[]): FolderChangesOutcome {
  const named = changes.flatMap((change) => ("paperId" in change ? [change.paperId] : []));
  const paperIds = [...new Set(named)].filter((paperId) => getPaper(library, paperId) !== undefined);
  const job = startJob(library, owner().id, { kind: "classify", paperIds });
  if (!job.ok) {
    return { ok: false, message: job.message };
  }
  const asked = changes.map((change) => (isDeletion(change) ? removalFor(change) : suggestionFor(change)));
  const isRemoval = (each: ProposedRemoval | ProposedSuggestion): each is ProposedRemoval => each.target.kind === "paper" || each.target.kind === "collection";
  const failed = (message: string): FolderChangesOutcome => {
    finishJob(library, job.value.id, { outcome: "failed", summary: message.slice(0, 500) });
    return { ok: false, message };
  };
  const removals = asked.filter(isRemoval);
  const readable = checkRemovals(removals);
  if (!readable.ok) {
    return failed(readable.message);
  }
  const filed = proposeCollectionSuggestions(
    library,
    job.value.id,
    asked.filter((each): each is ProposedSuggestion => !isRemoval(each)),
    { severalPerPaper: true },
  );
  if (!filed.ok) {
    return failed(filed.message);
  }
  const removed = proposeRemovals(library, job.value.id, removals);
  if (!removed.ok) {
    return failed(removed.message);
  }
  const proposed = filed.value.proposed.length + removed.value.proposed.length;
  const skipped = [
    ...filed.value.skipped.map((skip) => ({ index: asked.indexOf(skip.suggestion), reason: skip.reason })),
    ...removed.value.skipped.map((skip) => ({ index: asked.indexOf(skip.removal), reason: skip.reason })),
  ].sort((one, other) => one.index - other.index);
  finishJob(library, job.value.id, {
    outcome: "succeeded",
    summary: `Folder changes asked for in a conversation: ${String(proposed)} proposed, ${String(skipped.length)} skipped`,
  });
  return { ok: true, proposed, skipped };
}

export const folderChangesCall: LibraryCall<readonly FolderChange[], FolderChangesOutcome> = {
  channel: folderChangesChannel,
  parse: parseFolderChanges,
  run: (host, changes) => proposeFolderChanges({ library: host.library, owner: () => host.owner() }, changes),
};
