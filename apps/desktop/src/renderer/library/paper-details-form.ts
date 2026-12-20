import { paperDetailNames, type PaperAuthorInput, type PaperDetailEditNote, type PaperDetailName, type PaperDetailValues, type PaperDetailsEdit } from "../../shared/paper-details-api";

export type DetailsForm = Readonly<Record<PaperDetailName, string>>;

export type DetailsErrors = Partial<Record<PaperDetailName, string>>;

export type CheckedForm = { readonly ok: true; readonly edit: PaperDetailsEdit; readonly reset: readonly PaperDetailName[] } | { readonly ok: false; readonly errors: DetailsErrors };

export const detailLabels: Readonly<Record<PaperDetailName, string>> = {
  title: "標題",
  authors: "作者",
  year: "年份",
  venue: "期刊或會議",
  doi: "DOI",
  abstract: "摘要",
};

const longest = { title: 1000, name: 200, authors: 1000, venue: 500, abstract: 20_000 } as const;
const doiPattern = /^10\.\d{4,9}\/\S+$/u;

function authorText(author: PaperAuthorInput): string {
  if ("literal" in author) {
    return author.literal;
  }
  return author.given === undefined ? author.family : `${author.family}, ${author.given}`;
}

export function formFrom(values: PaperDetailValues): DetailsForm {
  return {
    title: values.title,
    authors: values.authors.map(authorText).join("; "),
    year: values.year === null ? "" : String(values.year),
    venue: values.venue ?? "",
    doi: values.doi ?? "",
    abstract: values.abstract ?? "",
  };
}

type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

function parseAuthor(part: string): Parsed<PaperAuthorInput> {
  const comma = part.search(/[,，]/u);
  if (comma < 0) {
    return part.length > longest.name ? { ok: false, error: `每位作者最多 ${String(longest.name)} 個字` } : { ok: true, value: { literal: part } };
  }
  const family = part.slice(0, comma).trim();
  const given = part.slice(comma + 1).trim();
  if (family.length === 0) {
    return { ok: false, error: "逗號前要寫姓" };
  }
  if (family.length > longest.name || given.length > longest.name) {
    return { ok: false, error: `每位作者最多 ${String(longest.name)} 個字` };
  }
  return { ok: true, value: given.length === 0 ? { family } : { family, given } };
}

const separators = /[;；\n]/u;

function endsPart(text: string, at: number): boolean {
  const gap = text.slice(at).search(/\S/u);
  return gap < 0 || separators.test(text.charAt(at + gap));
}

function knownAt(text: string, at: number, known: readonly PaperAuthorInput[]): { readonly author: PaperAuthorInput; readonly end: number } | undefined {
  let found: { readonly author: PaperAuthorInput; readonly end: number } | undefined;
  for (const author of known) {
    const name = authorText(author);
    const end = at + name.length;
    if (name.length > 0 && text.startsWith(name, at) && endsPart(text, end) && (found === undefined || end > found.end)) {
      found = { author, end };
    }
  }
  return found;
}

function splitAuthors(text: string, known: readonly PaperAuthorInput[]): readonly (PaperAuthorInput | string)[] {
  const parts: (PaperAuthorInput | string)[] = [];
  let at = 0;
  while (at < text.length) {
    const char = text.charAt(at);
    if (separators.test(char) || /\s/u.test(char)) {
      at += 1;
      continue;
    }
    const match = knownAt(text, at, known);
    if (match !== undefined) {
      parts.push(match.author);
      at = match.end;
      continue;
    }
    const next = text.slice(at).search(separators);
    const end = next < 0 ? text.length : at + next;
    parts.push(text.slice(at, end).trim());
    at = end;
  }
  return parts;
}

function checkKnown(author: PaperAuthorInput): Parsed<PaperAuthorInput> {
  const names = "literal" in author ? [author.literal] : [author.family, author.given ?? ""];
  return names.some((name) => name.length > longest.name) ? { ok: false, error: `每位作者最多 ${String(longest.name)} 個字` } : { ok: true, value: author };
}

export function parseAuthors(text: string, known: readonly PaperAuthorInput[] = []): Parsed<readonly PaperAuthorInput[]> {
  const parts = splitAuthors(text, known);
  if (parts.length > longest.authors) {
    return { ok: false, error: `作者最多 ${String(longest.authors)} 位` };
  }
  const authors: PaperAuthorInput[] = [];
  for (const part of parts) {
    const parsed = typeof part === "string" ? parseAuthor(part) : checkKnown(part);
    if (!parsed.ok) {
      return parsed;
    }
    authors.push(parsed.value);
  }
  return { ok: true, value: authors };
}

function within(text: string, max: number, label: string): Parsed<string> {
  return text.length > max ? { ok: false, error: `${label}最多 ${String(max)} 個字` } : { ok: true, value: text };
}

function parseYear(text: string): Parsed<number> {
  const year = /^\d{1,4}$/u.test(text) ? Number(text) : Number.NaN;
  return year >= 1 && year <= 9999 ? { ok: true, value: year } : { ok: false, error: "年份要是 1 到 9999 的整數" };
}

function parseDoi(text: string): Parsed<string> {
  return doiPattern.test(text) ? { ok: true, value: text } : { ok: false, error: "DOI 要像 10.1234/abcd 這樣" };
}

function parseDetail(name: PaperDetailName, text: string, values: PaperDetailValues): Parsed<PaperDetailsEdit> {
  const mapped = <T>(parsed: Parsed<T>, edit: (value: T) => PaperDetailsEdit): Parsed<PaperDetailsEdit> => (parsed.ok ? { ok: true, value: edit(parsed.value) } : parsed);
  switch (name) {
    case "title":
      return mapped(within(text, longest.title, "標題"), (title) => ({ title }));
    case "authors":
      return mapped(parseAuthors(text, values.authors), (authors) => ({ authors }));
    case "year":
      return mapped(parseYear(text), (year) => ({ year }));
    case "venue":
      return mapped(within(text, longest.venue, "期刊或會議"), (venue) => ({ venue }));
    case "doi":
      return mapped(parseDoi(text), (doi) => ({ doi }));
    case "abstract":
      return mapped(within(text, longest.abstract, "摘要"), (abstract) => ({ abstract }));
  }
}

export const emptyTitleError = "標題不能空白";

function cleared(name: PaperDetailName): Parsed<PaperDetailsEdit> {
  switch (name) {
    case "title":
      return { ok: false, error: emptyTitleError };
    case "authors":
      return { ok: true, value: { authors: [] } };
    case "year":
      return { ok: true, value: { year: null } };
    case "venue":
      return { ok: true, value: { venue: null } };
    case "doi":
      return { ok: true, value: { doi: null } };
    case "abstract":
      return { ok: true, value: { abstract: null } };
  }
}

const nobody: ReadonlySet<PaperDetailName> = new Set();

export function checkForm(values: PaperDetailValues, form: DetailsForm, edited: ReadonlySet<PaperDetailName> = nobody): CheckedForm {
  const initial = formFrom(values);
  let edit: PaperDetailsEdit = {};
  const reset: PaperDetailName[] = [];
  const errors: DetailsErrors = {};
  for (const name of paperDetailNames) {
    const text = form[name].trim();
    if (text === initial[name].trim()) {
      continue;
    }
    if (text.length === 0 && edited.has(name)) {
      reset.push(name);
      continue;
    }
    const parsed = text.length === 0 ? cleared(name) : parseDetail(name, text, values);
    if (parsed.ok) {
      edit = { ...edit, ...parsed.value };
    } else {
      errors[name] = parsed.error;
    }
  }
  return Object.keys(errors).length === 0 ? { ok: true, edit, reset } : { ok: false, errors };
}

const twoDigits = (value: number): string => String(value).padStart(2, "0");

export function editNote(note: PaperDetailEditNote): string {
  const at = new Date(note.at);
  if (Number.isNaN(at.getTime())) {
    return `${note.by} 改過`;
  }
  const day = `${String(at.getFullYear())}/${twoDigits(at.getMonth() + 1)}/${twoDigits(at.getDate())}`;
  return `${note.by} 在 ${day} ${twoDigits(at.getHours())}:${twoDigits(at.getMinutes())} 改過`;
}
