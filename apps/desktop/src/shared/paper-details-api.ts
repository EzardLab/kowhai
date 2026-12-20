export const paperDetailNames = ["title", "authors", "year", "venue", "doi", "abstract"] as const;

export type PaperDetailName = (typeof paperDetailNames)[number];

export type PaperAuthorInput = { readonly family: string; readonly given?: string } | { readonly literal: string };

export interface PaperDetailsEdit {
  readonly title?: string;
  readonly authors?: readonly PaperAuthorInput[];
  readonly year?: number | null;
  readonly venue?: string | null;
  readonly doi?: string | null;
  readonly abstract?: string | null;
}

export interface PaperDetailsChange {
  readonly paperId: string;
  readonly edit: PaperDetailsEdit;
}

export type PaperDetailsOutcome = { readonly ok: true } | { readonly ok: false; readonly message: string };

export interface PaperDetailValues {
  readonly title: string;
  readonly authors: readonly PaperAuthorInput[];
  readonly year: number | null;
  readonly venue: string | null;
  readonly doi: string | null;
  readonly abstract: string | null;
}

export interface PaperDetailEditNote {
  readonly by: string;
  readonly at: string;
}

export interface PaperDetailsView {
  readonly values: PaperDetailValues;
  readonly edits: Partial<Record<PaperDetailName, PaperDetailEditNote>>;
}

export interface PaperDetailsBridge {
  readonly paperDetails: (paperId: string) => Promise<PaperDetailsView | null>;
  readonly editPaperDetails: (change: PaperDetailsChange) => Promise<PaperDetailsOutcome>;
}

export const paperDetailsChannels = {
  read: "library:paper-details",
  edit: "library:edit-paper-details",
} as const;

const longestId = 200;
const longestText = 20_000;
const mostAuthors = 1000;

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

const text = (value: unknown, longest = longestText): value is string => typeof value === "string" && value.length <= longest;

const textOrNull = (value: unknown): value is string | null => value === null || text(value);

const yearOrNull = (value: unknown): value is number | null => value === null || (typeof value === "number" && Number.isInteger(value));

function author(value: unknown): PaperAuthorInput | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const literal: unknown = Reflect.get(value, "literal");
  const family: unknown = Reflect.get(value, "family");
  const given: unknown = Reflect.get(value, "given");
  if (text(literal, longestId) && family === undefined && given === undefined) {
    return { literal };
  }
  if (text(family, longestId) && literal === undefined) {
    if (given === undefined) {
      return { family };
    }
    return text(given, longestId) ? { family, given } : undefined;
  }
  return undefined;
}

function authors(value: unknown): PaperAuthorInput[] | undefined {
  if (!Array.isArray(value) || value.length > mostAuthors) {
    return undefined;
  }
  const parsed = value.map(author);
  return parsed.every((each): each is PaperAuthorInput => each !== undefined) ? parsed : undefined;
}

function edit(value: unknown): PaperDetailsEdit | undefined {
  if (!isObject(value) || Object.keys(value).some((key) => !paperDetailNames.some((name) => name === key))) {
    return undefined;
  }
  const title: unknown = Reflect.get(value, "title");
  const year: unknown = Reflect.get(value, "year");
  const venue: unknown = Reflect.get(value, "venue");
  const doi: unknown = Reflect.get(value, "doi");
  const abstract: unknown = Reflect.get(value, "abstract");
  const rawAuthors: unknown = Reflect.get(value, "authors");
  const people = rawAuthors === undefined ? undefined : authors(rawAuthors);
  if (
    (title !== undefined && !text(title)) ||
    (rawAuthors !== undefined && people === undefined) ||
    (year !== undefined && !yearOrNull(year)) ||
    (venue !== undefined && !textOrNull(venue)) ||
    (doi !== undefined && !textOrNull(doi)) ||
    (abstract !== undefined && !textOrNull(abstract))
  ) {
    return undefined;
  }
  return {
    ...(title === undefined ? {} : { title }),
    ...(people === undefined ? {} : { authors: people }),
    ...(year === undefined ? {} : { year }),
    ...(venue === undefined ? {} : { venue }),
    ...(doi === undefined ? {} : { doi }),
    ...(abstract === undefined ? {} : { abstract }),
  };
}

export function parsePaperDetailsChange(value: unknown): PaperDetailsChange | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const paperId: unknown = Reflect.get(value, "paperId");
  const parsed = edit(Reflect.get(value, "edit"));
  return text(paperId, longestId) && parsed !== undefined ? { paperId, edit: parsed } : undefined;
}

export function parsePaperId(value: unknown): string | undefined {
  return text(value, longestId) && value.length > 0 ? value : undefined;
}

export function isPaperDetailsOutcome(value: unknown): value is PaperDetailsOutcome {
  if (!isObject(value)) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  return ok === true || (ok === false && text(Reflect.get(value, "message"), 1000));
}

function isEditNote(value: unknown): value is PaperDetailEditNote {
  return isObject(value) && text(Reflect.get(value, "by"), 1000) && text(Reflect.get(value, "at"), 100);
}

function isValues(value: unknown): value is PaperDetailValues {
  return (
    isObject(value) &&
    text(Reflect.get(value, "title")) &&
    authors(Reflect.get(value, "authors")) !== undefined &&
    yearOrNull(Reflect.get(value, "year")) &&
    textOrNull(Reflect.get(value, "venue")) &&
    textOrNull(Reflect.get(value, "doi")) &&
    textOrNull(Reflect.get(value, "abstract"))
  );
}

export function isPaperDetailsView(value: unknown): value is PaperDetailsView | null {
  if (value === null) {
    return true;
  }
  if (!isObject(value) || !isValues(Reflect.get(value, "values"))) {
    return false;
  }
  const edits: unknown = Reflect.get(value, "edits");
  return isObject(edits) && Object.entries(edits).every(([name, note]) => paperDetailNames.some((each) => each === name) && isEditNote(note));
}
