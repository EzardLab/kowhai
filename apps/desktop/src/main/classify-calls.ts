import { folderPaths } from "@kowhai/agent-runner";
import {
  finishJob,
  getCollectionSuggestion,
  getPaper,
  getRemovalSuggestion,
  isPendingCollectionSuggestion,
  isPendingRemovalSuggestion,
  listCollectionSuggestions,
  listPaperCollections,
  listRemovalSuggestions,
  proposeCollectionSuggestions,
  rejectCollectionSuggestion,
  rejectRemovalSuggestion,
  startJob,
  verifyCollectionSuggestion,
  verifyRemovalSuggestion,
  type AnyCollectionSuggestion,
  type AnyRemovalSuggestion,
  type Library,
  type Member,
  type PaperCollection,
  type ProposedSuggestion,
} from "@kowhai/core";
import {
  classifyChannels,
  parseClassifyReject,
  parseProposeInput,
  parseSuggestionId,
  type ClassifyOutcome,
  type ClassifyProposeInput,
  type ClassifyProposeOutcome,
  type ClassifyRejectInput,
  type ClassifySkip,
  type ClassifySuggestion,
  type ClassifyTarget,
  type ProposedClassification,
} from "../shared/classify";
import { serveLibraryCall, type IpcHandle, type LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";

export interface ClassifyHost {
  readonly library: Library;
  readonly owner: () => Member;
}

const agentSummary = "Folder suggestions proposed by an agent through the library socket";

function paperTitle(library: Library, paperId: string): string {
  const title = getPaper(library, paperId)?.csl.title;
  return title !== undefined && title.trim() !== "" ? title.trim() : "未命名論文";
}

function targetOf(suggestion: AnyCollectionSuggestion, paths: ReadonlyMap<string, string>): ClassifyTarget {
  const wanted = suggestion.target;
  if (wanted.kind === "existing") {
    return { kind: "existing", folderId: wanted.collectionId, folderPath: paths.get(wanted.collectionId) ?? "" };
  }
  const parentPath = wanted.parentId === undefined ? undefined : paths.get(wanted.parentId);
  return {
    kind: "new",
    name: wanted.name,
    ...(wanted.parentId === undefined ? {} : { parentId: wanted.parentId }),
    ...(parentPath === undefined ? {} : { parentPath }),
  };
}

function countInside(folders: readonly PaperCollection[], folderId: string): number {
  const inside = new Set([folderId]);
  for (const parentId of inside) {
    for (const folder of folders) {
      if (folder.parentId === parentId) {
        inside.add(folder.id);
      }
    }
  }
  return inside.size - 1;
}

function pendingRemoval(library: Library, { id, jobId, reason, target }: AnyRemovalSuggestion, folders: readonly PaperCollection[], paths: ReadonlyMap<string, string>): ClassifySuggestion {
  if (target.kind === "paper") {
    const gone = getPaper(library, target.paperId) === undefined;
    return { id, jobId, reason, paperId: target.paperId, paperTitle: gone ? "已不在書庫的論文" : paperTitle(library, target.paperId), target: { kind: "delete-paper" } };
  }
  const { collectionId } = target;
  return {
    id,
    jobId,
    reason,
    target: { kind: "delete-folder", folderId: collectionId, folderPath: paths.get(collectionId) ?? "已不存在的資料夾", subfolders: countInside(folders, collectionId) },
  };
}

export function pendingSuggestions(host: ClassifyHost): readonly ClassifySuggestion[] {
  const folders = listPaperCollections(host.library);
  const paths = folderPaths(folders);
  const removals = listRemovalSuggestions(host.library, { state: "pending" }).map((removal) => pendingRemoval(host.library, removal, folders, paths));
  const filings = listCollectionSuggestions(host.library, { state: "pending" }).map((suggestion) => {
    const { paperId, fromCollectionId } = suggestion;
    const fromFolderPath = fromCollectionId === undefined ? undefined : paths.get(fromCollectionId);
    return {
      id: suggestion.id,
      ...(paperId === undefined ? {} : { paperId, paperTitle: paperTitle(host.library, paperId) }),
      ...(fromFolderPath === undefined ? {} : { fromFolderPath }),
      target: targetOf(suggestion, paths),
      reason: suggestion.reason,
      jobId: suggestion.jobId,
    };
  });
  return [...filings, ...removals];
}

type Mapped = { readonly ok: true; readonly proposal: ProposedSuggestion } | { readonly ok: false; readonly reason: ClassifySkip };

function mapProposal(item: ProposedClassification, allowNewFolders: boolean): Mapped {
  if (item.folderId !== undefined) {
    return { ok: true, proposal: { paperId: item.paperId, target: { kind: "existing", collectionId: item.folderId }, reason: item.reason } };
  }
  if (item.newFolder === undefined) {
    return { ok: false, reason: "no-folder" };
  }
  if (!allowNewFolders) {
    return { ok: false, reason: "new-folder-not-allowed" };
  }
  const { name, parentId } = item.newFolder;
  return { ok: true, proposal: { paperId: item.paperId, target: { kind: "new", name, ...(parentId === undefined ? {} : { parentId }) }, reason: item.reason } };
}

export function proposeClassification(host: ClassifyHost, input: ClassifyProposeInput): ClassifyProposeOutcome {
  const { library } = host;
  const skipped: { paperId: string; reason: ClassifySkip }[] = [];
  const proposals: ProposedSuggestion[] = [];
  for (const item of input.suggestions) {
    if (getPaper(library, item.paperId) === undefined) {
      skipped.push({ paperId: item.paperId, reason: "paper-not-found" });
      continue;
    }
    const mapped = mapProposal(item, input.allowNewFolders);
    if (mapped.ok) {
      proposals.push(mapped.proposal);
    } else {
      skipped.push({ paperId: item.paperId, reason: mapped.reason });
    }
  }
  const paperIds = [...new Set(input.suggestions.map((item) => item.paperId).filter((paperId) => getPaper(library, paperId) !== undefined))];
  if (paperIds.length === 0) {
    return { ok: false, message: "None of these papers are in the library" };
  }
  const job = startJob(library, host.owner().id, { kind: "classify", paperIds });
  if (!job.ok) {
    return { ok: false, message: job.message };
  }
  const result = proposeCollectionSuggestions(library, job.value.id, proposals);
  if (!result.ok) {
    finishJob(library, job.value.id, { outcome: "failed", summary: result.message.slice(0, 500) });
    return { ok: false, message: result.message };
  }
  for (const skip of result.value.skipped) {
    skipped.push({ paperId: skip.suggestion.paperId ?? "", reason: skip.reason });
  }
  const order = new Map(input.suggestions.map((item, index) => [item.paperId, index]));
  skipped.sort((a, b) => (order.get(a.paperId) ?? 0) - (order.get(b.paperId) ?? 0));
  finishJob(library, job.value.id, { outcome: "succeeded", summary: `${agentSummary}: ${String(result.value.proposed.length)} proposed, ${String(skipped.length)} skipped` });
  return {
    ok: true,
    jobId: job.value.id,
    proposed: result.value.proposed.map((suggestion) => ({ id: suggestion.id, paperId: suggestion.paperId ?? "" })),
    skipped,
  };
}

const noReason = "沒有填原因";
const handled = "這個資料夾變更已經處理過，或已不存在。";

function pendingById(library: Library, suggestionId: string) {
  const found = getCollectionSuggestion(library, suggestionId);
  return found !== undefined && isPendingCollectionSuggestion(found) ? found : undefined;
}

function pendingRemovalById(library: Library, suggestionId: string) {
  const found = getRemovalSuggestion(library, suggestionId);
  return found !== undefined && isPendingRemovalSuggestion(found) ? found : undefined;
}

export function acceptSuggestion(host: ClassifyHost, suggestionId: string): ClassifyOutcome {
  const removal = pendingRemovalById(host.library, suggestionId);
  if (removal !== undefined) {
    const removed = verifyRemovalSuggestion(host.library, removal, host.owner());
    return removed.ok ? { ok: true } : { ok: false, message: removed.message };
  }
  const suggestion = pendingById(host.library, suggestionId);
  if (suggestion === undefined) {
    return { ok: false, message: handled };
  }
  const result = verifyCollectionSuggestion(host.library, suggestion, host.owner());
  return result.ok ? { ok: true, folderId: result.value.collection.id } : { ok: false, message: result.message };
}

export function rejectSuggestion(host: ClassifyHost, input: ClassifyRejectInput): ClassifyOutcome {
  const reason = input.reason.trim() === "" ? noReason : input.reason;
  const removal = pendingRemovalById(host.library, input.suggestionId);
  if (removal !== undefined) {
    const kept = rejectRemovalSuggestion(host.library, removal, host.owner(), reason);
    return kept.ok ? { ok: true } : { ok: false, message: kept.message };
  }
  const suggestion = pendingById(host.library, input.suggestionId);
  if (suggestion === undefined) {
    return { ok: false, message: handled };
  }
  const result = rejectCollectionSuggestion(host.library, suggestion, host.owner(), reason);
  return result.ok ? { ok: true } : { ok: false, message: result.message };
}

export const classifyPendingCall: LibraryCall<null, readonly ClassifySuggestion[]> = {
  channel: classifyChannels.pending,
  parse: (input) => (input === undefined || input === null ? null : undefined),
  run: (host) => pendingSuggestions(host),
};

export const classifyProposeCall: LibraryCall<ClassifyProposeInput, ClassifyProposeOutcome> = {
  channel: classifyChannels.propose,
  parse: parseProposeInput,
  run: (host, input) => proposeClassification(host, input),
};

export const classifyAcceptCall: LibraryCall<string, ClassifyOutcome> = {
  channel: classifyChannels.accept,
  parse: parseSuggestionId,
  run: (host, suggestionId) => acceptSuggestion(host, suggestionId),
};

export const classifyRejectCall: LibraryCall<ClassifyRejectInput, ClassifyOutcome> = {
  channel: classifyChannels.reject,
  parse: parseClassifyReject,
  run: (host, input) => rejectSuggestion(host, input),
};

export const agentClassifyCalls = [classifyPendingCall, classifyProposeCall] as const;

export function serveClassify(ipc: IpcHandle, host: LibraryHost): void {
  serveLibraryCall(ipc, host, classifyPendingCall);
  serveLibraryCall(ipc, host, classifyAcceptCall);
  serveLibraryCall(ipc, host, classifyRejectCall);
}
