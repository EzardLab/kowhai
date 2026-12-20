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
  readonly reset?: readonly PaperDetailName[];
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

type Limits = { readonly name: number; readonly count: number };

const editLimits: Limits = { name: longestId, count: mostAuthors };
const storedLimits: Limits = { name: Number.POSITIVE_INFINITY, count: Number.POSITIVE_INFINITY };

function author(value: unknown, limits: Limits): PaperAuthorInput | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const literal: unknown = Reflect.get(value, "literal");
  const family: unknown = Reflect.get(value, "family");
  const given: unknown = Reflect.get(value, "given");
  if (text(literal, limits.name) && family === undefined && given === undefined) {
    return { literal };
  }
  if (text(family, limits.name) && literal === undefined) {
    if (given === undefined) {
      return { family };
    }
    return text(given, limits.name) ? { family, given } : undefined;
  }
  return undefined;
}

function authors(value: unknown, limits: Limits): PaperAuthorInput[] | undefined {
  if (!Array.isArray(value) || value.length > limits.count) {
    return undefined;
  }
  const parsed = value.map((each) => author(each, limits));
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
  const people = rawAuthors === undefined ? undefined : authors(rawAuthors, editLimits);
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

const isDetailName = (value: unknown): value is PaperDetailName => paperDetailNames.some((name) => name === value);

function resetNames(value: unknown): readonly PaperDetailName[] | undefined {
  return Array.isArray(value) && value.length <= paperDetailNames.length && value.every(isDetailName) ? value : undefined;
}

export function parsePaperDetailsChange(value: unknown): PaperDetailsChange | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const paperId: unknown = Reflect.get(value, "paperId");
  const parsed = edit(Reflect.get(value, "edit"));
  const rawReset: unknown = Reflect.get(value, "reset");
  const reset = rawReset === undefined ? undefined : resetNames(rawReset);
  if (!text(paperId, longestId) || parsed === undefined || (rawReset !== undefined && reset === undefined)) {
    return undefined;
  }
  return reset === undefined ? { paperId, edit: parsed } : { paperId, edit: parsed, reset };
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

const anyText = (value: unknown): value is string => typeof value === "string";

const anyTextOrNull = (value: unknown): value is string | null => value === null || anyText(value);

function isEditNote(value: unknown): value is PaperDetailEditNote {
  return isObject(value) && anyText(Reflect.get(value, "by")) && anyText(Reflect.get(value, "at"));
}

function isValues(value: unknown): value is PaperDetailValues {
  return (
    isObject(value) &&
    anyText(Reflect.get(value, "title")) &&
    authors(Reflect.get(value, "authors"), storedLimits) !== undefined &&
    yearOrNull(Reflect.get(value, "year")) &&
    anyTextOrNull(Reflect.get(value, "venue")) &&
    anyTextOrNull(Reflect.get(value, "doi")) &&
    anyTextOrNull(Reflect.get(value, "abstract"))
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
