export const citationStyles = ["apa", "bibtex"] as const;

export type CitationStyle = (typeof citationStyles)[number];

export interface CopyCitationRequest {
  readonly paperId: string;
  readonly style: CitationStyle;
}

export type CopyOutcome = { readonly ok: true; readonly text: string } | { readonly ok: false; readonly message: string };

export type NoteExportOutcome =
  | { readonly state: "saved"; readonly path: string }
  | { readonly state: "cancelled" }
  | { readonly state: "failed"; readonly message: string };

export interface CitationsBridge {
  readonly copyCitation: (paperId: string, style: CitationStyle) => Promise<CopyOutcome>;
  readonly copyQuote: (annotationId: string) => Promise<CopyOutcome>;
  readonly exportNote: (paperId: string) => Promise<NoteExportOutcome>;
}

export const citationChannels = {
  copyCitation: "citations:copy-citation",
  copyQuote: "citations:copy-quote",
  exportNote: "citations:export-note",
} as const;

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function stringAt(value: object, key: string): string | undefined {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : undefined;
}

function isCitationStyle(value: unknown): value is CitationStyle {
  return citationStyles.some((style) => style === value);
}

export function parseItemId(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function parseCopyCitation(value: unknown): CopyCitationRequest | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const paperId = parseItemId(Reflect.get(value, "paperId"));
  const style: unknown = Reflect.get(value, "style");
  return paperId === undefined || !isCitationStyle(style) ? undefined : { paperId, style };
}

export function isCopyOutcome(value: unknown): value is CopyOutcome {
  if (!isRecord(value)) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  if (ok === true) {
    return stringAt(value, "text") !== undefined;
  }
  return ok === false && stringAt(value, "message") !== undefined;
}

export function isNoteExportOutcome(value: unknown): value is NoteExportOutcome {
  if (!isRecord(value)) {
    return false;
  }
  switch (Reflect.get(value, "state")) {
    case "saved":
      return stringAt(value, "path") !== undefined;
    case "cancelled":
      return true;
    case "failed":
      return stringAt(value, "message") !== undefined;
    default:
      return false;
  }
}
