export type CollectionAction =
  | { readonly kind: "create"; readonly name: string; readonly parentId?: string }
  | { readonly kind: "rename"; readonly id: string; readonly name: string }
  | { readonly kind: "remove"; readonly id: string }
  | { readonly kind: "add"; readonly id: string; readonly paperIds: readonly string[] }
  | { readonly kind: "take-out"; readonly id: string; readonly paperIds: readonly string[] };

export type CollectionOutcome = { readonly ok: true; readonly id: string } | { readonly ok: false; readonly message: string };

export const collectionChannel = "library:collection";

const text = (value: unknown): value is string => typeof value === "string";

const ids = (value: unknown): value is readonly string[] => Array.isArray(value) && value.length > 0 && value.every(text);

export function parseCollectionAction(value: unknown): CollectionAction | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const kind: unknown = Reflect.get(value, "kind");
  const id: unknown = Reflect.get(value, "id");
  const name: unknown = Reflect.get(value, "name");
  const parentId: unknown = Reflect.get(value, "parentId");
  const paperIds: unknown = Reflect.get(value, "paperIds");
  switch (kind) {
    case "create":
      if (!text(name)) {
        return undefined;
      }
      if (parentId === undefined) {
        return { kind, name };
      }
      return text(parentId) ? { kind, name, parentId } : undefined;
    case "rename":
      return text(id) && text(name) ? { kind, id, name } : undefined;
    case "remove":
      return text(id) ? { kind, id } : undefined;
    case "add":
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
  return ok === true ? text(Reflect.get(value, "id")) : ok === false && text(Reflect.get(value, "message"));
}
