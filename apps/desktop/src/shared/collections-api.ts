export type CollectionAction =
  | { readonly kind: "create"; readonly name: string; readonly parentId?: string }
  | { readonly kind: "rename"; readonly id: string; readonly name: string }
  | { readonly kind: "remove"; readonly id: string }
  | { readonly kind: "add"; readonly id: string; readonly paperIds: readonly string[]; readonly batch?: string }
  | { readonly kind: "take-out"; readonly id: string; readonly paperIds: readonly string[] };

export type CollectionOutcome = { readonly ok: true; readonly id: string } | { readonly ok: false; readonly message: string };

export const collectionChannel = "library:collection";

const longestId = 200;
const longestName = 1000;
const mostPapers = 50_000;

const text = (value: unknown, longest = longestId): value is string => typeof value === "string" && value.length <= longest;

const name = (value: unknown): value is string => text(value, longestName);

const ids = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.length > 0 && value.length <= mostPapers && value.every((each) => text(each));

export function parseCollectionAction(value: unknown): CollectionAction | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const kind: unknown = Reflect.get(value, "kind");
  const id: unknown = Reflect.get(value, "id");
  const label: unknown = Reflect.get(value, "name");
  const parentId: unknown = Reflect.get(value, "parentId");
  const paperIds: unknown = Reflect.get(value, "paperIds");
  switch (kind) {
    case "create":
      if (!name(label)) {
        return undefined;
      }
      if (parentId === undefined) {
        return { kind, name: label };
      }
      return text(parentId) ? { kind, name: label, parentId } : undefined;
    case "rename":
      return text(id) && name(label) ? { kind, id, name: label } : undefined;
    case "remove":
      return text(id) ? { kind, id } : undefined;
    case "add": {
      const batch: unknown = Reflect.get(value, "batch");
      if (!text(id) || !ids(paperIds) || (batch !== undefined && !(typeof batch === "string" && batch.length > 0 && text(batch)))) {
        return undefined;
      }
      return batch === undefined ? { kind, id, paperIds: [...paperIds] } : { kind, id, paperIds: [...paperIds], batch };
    }
    case "take-out":
      return text(id) && ids(paperIds) ? { kind, id, paperIds: [...paperIds] } : undefined;
    default:
      return undefined;
  }
}

export function isCollectionOutcome(value: unknown): value is CollectionOutcome {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  return ok === true ? text(Reflect.get(value, "id")) : ok === false && name(Reflect.get(value, "message"));
}
