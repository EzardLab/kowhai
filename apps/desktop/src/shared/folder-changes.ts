import { filled, isRecord, maxProposedSuggestions, maxSuggestionReasonLength, readFolder, stringAt, type ClassifySkip, type ProposedFolder } from "./classify";

export type FolderPlace = { readonly folderId: string } | { readonly newFolder: ProposedFolder };

export type FolderChange =
  | { readonly kind: "create"; readonly newFolder: ProposedFolder; readonly reason: string }
  | { readonly kind: "copy"; readonly paperId: string; readonly to: FolderPlace; readonly reason: string }
  | { readonly kind: "move"; readonly paperId: string; readonly fromFolderId: string; readonly to: FolderPlace; readonly reason: string }
  | FolderDeletion;

export type FolderDeletion =
  | { readonly kind: "delete-paper"; readonly paperId: string; readonly reason: string }
  | { readonly kind: "delete-folder"; readonly folderId: string; readonly reason: string };

export type FolderChangeSkip = Exclude<ClassifySkip, "new-folder-not-allowed" | "no-folder">;

export type FolderChangesOutcome =
  | { readonly ok: true; readonly proposed: number; readonly skipped: readonly { readonly index: number; readonly reason: FolderChangeSkip }[] }
  | { readonly ok: false; readonly message: string };

export const folderChangesChannel = "folders:propose";

function readPlace(value: unknown): FolderPlace | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const folderId = stringAt(value, "folderId");
  const rawFolder: unknown = Reflect.get(value, "newFolder");
  if (filled(folderId)) {
    return rawFolder === undefined ? { folderId } : undefined;
  }
  const newFolder = readFolder(rawFolder);
  return newFolder === undefined ? undefined : { newFolder };
}

function readChange(value: unknown): FolderChange | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const kind = stringAt(value, "kind");
  const reason = stringAt(value, "reason");
  if (!filled(reason) || reason.trim().length > maxSuggestionReasonLength) {
    return undefined;
  }
  if (kind === "create") {
    const newFolder = readFolder(Reflect.get(value, "newFolder"));
    return newFolder === undefined ? undefined : { kind, newFolder, reason };
  }
  if (kind === "delete-folder") {
    const folderId = stringAt(value, "folderId");
    return filled(folderId) ? { kind, folderId, reason } : undefined;
  }
  const paperId = stringAt(value, "paperId");
  if (kind === "delete-paper") {
    return filled(paperId) ? { kind, paperId, reason } : undefined;
  }
  const to = readPlace(Reflect.get(value, "to"));
  if (!filled(paperId) || to === undefined) {
    return undefined;
  }
  if (kind === "copy") {
    return { kind, paperId, to, reason };
  }
  const fromFolderId = stringAt(value, "fromFolderId");
  return kind === "move" && filled(fromFolderId) ? { kind, paperId, fromFolderId, to, reason } : undefined;
}

export function parseFolderChanges(value: unknown): readonly FolderChange[] | undefined {
  const raw: unknown = isRecord(value) ? Reflect.get(value, "changes") : undefined;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > maxProposedSuggestions) {
    return undefined;
  }
  const changes: FolderChange[] = [];
  for (const item of raw) {
    const change = readChange(item);
    if (change === undefined) {
      return undefined;
    }
    changes.push(change);
  }
  return changes;
}
