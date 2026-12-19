import { finishJob, getPaper, proposeCollectionSuggestions, startJob, type ProposedSuggestion, type SuggestionTarget } from "@kowhai/core";
import type { ProposedFolder } from "../shared/classify";
import { folderChangesChannel, parseFolderChanges, type FolderChange, type FolderChangesOutcome, type FolderPlace } from "../shared/folder-changes";
import type { ClassifyHost } from "./classify-calls";
import type { LibraryCall } from "./library-calls";

function newTarget({ name, parentId }: ProposedFolder): SuggestionTarget {
  return { kind: "new", name, ...(parentId === undefined ? {} : { parentId }) };
}

function targetFor(place: FolderPlace): SuggestionTarget {
  return "folderId" in place ? { kind: "existing", collectionId: place.folderId } : newTarget(place.newFolder);
}

function suggestionFor(change: FolderChange): ProposedSuggestion {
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
  const named = changes.flatMap((change) => (change.kind === "create" ? [] : [change.paperId]));
  const paperIds = [...new Set(named)].filter((paperId) => getPaper(library, paperId) !== undefined);
  const job = startJob(library, owner().id, { kind: "classify", paperIds });
  if (!job.ok) {
    return { ok: false, message: job.message };
  }
  const suggestions = changes.map(suggestionFor);
  const result = proposeCollectionSuggestions(library, job.value.id, suggestions, { severalPerPaper: true });
  if (!result.ok) {
    finishJob(library, job.value.id, { outcome: "failed", summary: result.message.slice(0, 500) });
    return { ok: false, message: result.message };
  }
  const proposed = result.value.proposed.length;
  const skipped = result.value.skipped.map((skip) => ({ index: suggestions.indexOf(skip.suggestion), reason: skip.reason }));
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
