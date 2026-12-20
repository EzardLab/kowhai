export type ClassifyTarget =
  | { readonly kind: "existing"; readonly folderId: string; readonly folderPath: string }
  | { readonly kind: "new"; readonly name: string; readonly parentId?: string; readonly parentPath?: string }
  | { readonly kind: "delete-paper" }
  | { readonly kind: "delete-folder"; readonly folderId: string; readonly folderPath: string; readonly subfolders: number };

export interface ClassifySuggestion {
  readonly id: string;
  readonly paperId?: string;
  readonly paperTitle?: string;
  readonly fromFolderPath?: string;
  readonly target: ClassifyTarget;
  readonly reason: string;
  readonly jobId: string;
}

export interface ProposedFolder {
  readonly name: string;
  readonly parentId?: string;
}

export interface ProposedClassification {
  readonly paperId: string;
  readonly folderId?: string;
  readonly newFolder?: ProposedFolder;
  readonly reason: string;
}

export interface ClassifyProposeInput {
  readonly suggestions: readonly ProposedClassification[];
  readonly allowNewFolders: boolean;
}

export type ClassifySkip = "paper-not-found" | "collection-not-found" | "already-in-collection" | "not-in-collection" | "collection-exists" | "already-pending" | "duplicate" | "new-folder-not-allowed" | "no-folder";

export type ClassifyProposeOutcome =
  | {
      readonly ok: true;
      readonly jobId: string;
      readonly proposed: readonly { readonly id: string; readonly paperId: string }[];
      readonly skipped: readonly { readonly paperId: string; readonly reason: ClassifySkip }[];
    }
  | { readonly ok: false; readonly message: string };

export interface ClassifyRejectInput {
  readonly suggestionId: string;
  readonly reason: string;
}

export type ClassifyOutcome = { readonly ok: true; readonly folderId?: string } | { readonly ok: false; readonly message: string };

export interface ClassifyBridge {
  readonly pending: () => Promise<readonly ClassifySuggestion[]>;
  readonly accept: (suggestionId: string) => Promise<ClassifyOutcome>;
  readonly reject: (suggestionId: string, reason: string) => Promise<ClassifyOutcome>;
}

export const classifyChannels = {
  pending: "classify:pending",
  propose: "classify:propose",
  accept: "classify:accept",
  reject: "classify:reject",
} as const;

export const maxProposedSuggestions = 500;
export const maxSuggestionReasonLength = 500;

export function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function stringAt(value: object, key: string): string | undefined {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : undefined;
}

export function filled(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== "";
}

export function readFolder(value: unknown): ProposedFolder | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const name = stringAt(value, "name");
  const parentId: unknown = Reflect.get(value, "parentId");
  if (!filled(name) || (parentId !== undefined && typeof parentId !== "string")) {
    return undefined;
  }
  return parentId === undefined ? { name } : { name, parentId };
}

function readProposed(value: unknown): ProposedClassification | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const paperId = stringAt(value, "paperId");
  const reason = stringAt(value, "reason");
  const folderId: unknown = Reflect.get(value, "folderId");
  const rawFolder: unknown = Reflect.get(value, "newFolder");
  if (!filled(paperId) || !filled(reason) || reason.trim().length > maxSuggestionReasonLength || (folderId !== undefined && typeof folderId !== "string")) {
    return undefined;
  }
  const newFolder = rawFolder === undefined ? undefined : readFolder(rawFolder);
  if (rawFolder !== undefined && newFolder === undefined) {
    return undefined;
  }
  return { paperId, reason, ...(folderId === undefined ? {} : { folderId }), ...(newFolder === undefined ? {} : { newFolder }) };
}

export function parseProposeInput(value: unknown): ClassifyProposeInput | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const raw: unknown = Reflect.get(value, "suggestions");
  const allow: unknown = Reflect.get(value, "allowNewFolders");
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > maxProposedSuggestions || (allow !== undefined && typeof allow !== "boolean")) {
    return undefined;
  }
  const suggestions: ProposedClassification[] = [];
  for (const item of raw) {
    const read = readProposed(item);
    if (read === undefined) {
      return undefined;
    }
    suggestions.push(read);
  }
  return { suggestions, allowNewFolders: allow === true };
}

export function parseSuggestionId(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function parseClassifyReject(value: unknown): ClassifyRejectInput | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const suggestionId = stringAt(value, "suggestionId");
  const reason = stringAt(value, "reason");
  return filled(suggestionId) && reason !== undefined ? { suggestionId, reason } : undefined;
}

function isOptionalText(value: object, key: string): boolean {
  const field: unknown = Reflect.get(value, key);
  return field === undefined || typeof field === "string";
}

function isTarget(value: unknown): value is ClassifyTarget {
  if (!isRecord(value)) {
    return false;
  }
  const kind: unknown = Reflect.get(value, "kind");
  if (kind === "existing") {
    return stringAt(value, "folderId") !== undefined && stringAt(value, "folderPath") !== undefined;
  }
  if (kind === "delete-paper") {
    return true;
  }
  if (kind === "delete-folder") {
    return stringAt(value, "folderId") !== undefined && stringAt(value, "folderPath") !== undefined && typeof Reflect.get(value, "subfolders") === "number";
  }
  const parentId: unknown = Reflect.get(value, "parentId");
  const parentPath: unknown = Reflect.get(value, "parentPath");
  return (
    kind === "new" &&
    stringAt(value, "name") !== undefined &&
    (parentId === undefined || typeof parentId === "string") &&
    (parentPath === undefined || typeof parentPath === "string")
  );
}

export function isClassifySuggestions(value: unknown): value is readonly ClassifySuggestion[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item: unknown) =>
        isRecord(item) &&
        ["id", "reason", "jobId"].every((key) => stringAt(item, key) !== undefined) &&
        ["paperId", "paperTitle", "fromFolderPath"].every((key) => isOptionalText(item, key)) &&
        isTarget(Reflect.get(item, "target")),
    )
  );
}

export function isClassifyOutcome(value: unknown): value is ClassifyOutcome {
  if (!isRecord(value)) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  const folderId: unknown = Reflect.get(value, "folderId");
  return (ok === true && (folderId === undefined || typeof folderId === "string")) || (ok === false && stringAt(value, "message") !== undefined);
}
