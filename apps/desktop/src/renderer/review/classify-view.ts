import type { ClassifySuggestion } from "../../shared/classify";

export interface SuggestionGroup {
  readonly key: string;
  readonly label: string;
  readonly isNew: boolean;
  readonly items: readonly ClassifySuggestion[];
}

function groupOf(suggestion: ClassifySuggestion): Omit<SuggestionGroup, "items"> {
  const target = suggestion.target;
  if (target.kind === "existing") {
    return { key: `existing:${target.folderId}`, label: target.folderPath, isNew: false };
  }
  const label = target.parentPath === undefined ? target.name : `${target.parentPath} / ${target.name}`;
  return { key: `new:${target.parentId ?? ""}:${target.name.trim().toLocaleLowerCase()}`, label, isNew: true };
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
    .sort((a, b) => Number(a.isNew) - Number(b.isNew) || a.label.localeCompare(b.label));
}
