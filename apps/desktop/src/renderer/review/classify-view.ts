import type { ClassifySuggestion } from "../../shared/classify";

export interface SuggestionGroup {
  readonly key: string;
  readonly label: string;
  readonly isNew: boolean;
  readonly deletes: boolean;
  readonly items: readonly ClassifySuggestion[];
}

function groupOf(suggestion: ClassifySuggestion): Omit<SuggestionGroup, "items"> {
  const target = suggestion.target;
  if (target.kind === "existing") {
    return { key: `existing:${target.folderId}`, label: target.folderPath, isNew: false, deletes: false };
  }
  if (target.kind === "delete-folder") {
    return { key: "delete-folder", label: "刪除資料夾", isNew: false, deletes: true };
  }
  if (target.kind === "delete-paper") {
    return { key: "delete-paper", label: "刪除論文", isNew: false, deletes: true };
  }
  const label = target.parentPath === undefined ? target.name : `${target.parentPath} / ${target.name}`;
  return { key: `new:${target.parentId ?? ""}:${target.name.trim().toLocaleLowerCase()}`, label, isNew: true, deletes: false };
}

export function suggestionTitle({ paperTitle, target }: ClassifySuggestion): string {
  return target.kind === "delete-folder" ? target.folderPath : (paperTitle ?? "建立空資料夾");
}

export function deletionNote({ target }: ClassifySuggestion): string | undefined {
  if (target.kind === "delete-paper") {
    return "會從書庫刪除，連同它的標註、筆記和 AI 論點。";
  }
  if (target.kind !== "delete-folder") {
    return undefined;
  }
  return target.subfolders === 0 ? "裡面的論文會留在書庫。" : `連同裡面的 ${String(target.subfolders)} 個子資料夾一起刪除。裡面的論文會留在書庫。`;
}

export function paperCount(items: readonly ClassifySuggestion[]): number {
  return new Set(items.flatMap((item) => item.paperId ?? [])).size;
}

export function groupSuggestions(suggestions: readonly ClassifySuggestion[]): SuggestionGroup[] {
  const groups = new Map<string, { readonly head: Omit<SuggestionGroup, "items">; readonly items: ClassifySuggestion[] }>();
  for (const suggestion of suggestions) {
    const head = groupOf(suggestion);
    const found = groups.get(head.key);
    if (found === undefined) {
      groups.set(head.key, { head, items: [suggestion] });
    } else {
      found.items.push(suggestion);
    }
  }
  return [...groups.values()]
    .map(({ head, items }) => ({ ...head, items }))
    .sort((a, b) => Number(a.deletes) - Number(b.deletes) || Number(a.isNew) - Number(b.isNew) || a.label.localeCompare(b.label));
}
