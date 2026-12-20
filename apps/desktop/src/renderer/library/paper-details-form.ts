import type { PaperAuthorInput, PaperDetailEditNote, PaperDetailName, PaperDetailValues, PaperDetailsEdit } from "../../shared/paper-details-api";

export type DetailsForm = Readonly<Record<PaperDetailName, string>>;

export type DetailsErrors = Partial<Record<PaperDetailName, string>>;

export type CheckedForm = { readonly ok: true; readonly edit: PaperDetailsEdit } | { readonly ok: false; readonly errors: DetailsErrors };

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

export function parseAuthors(text: string): Parsed<readonly PaperAuthorInput[]> {
  const parts = text
    .split(/[;；\n]/u)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length > longest.authors) {
    return { ok: false, error: `作者最多 ${String(longest.authors)} 位` };
  }
  const authors: PaperAuthorInput[] = [];
  for (const part of parts) {
    const parsed = parseAuthor(part);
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

function parseDetail(name: PaperDetailName, text: string): Parsed<PaperDetailsEdit> {
  const mapped = <T>(parsed: Parsed<T>, edit: (value: T) => PaperDetailsEdit): Parsed<PaperDetailsEdit> => (parsed.ok ? { ok: true, value: edit(parsed.value) } : parsed);
  switch (name) {
    case "title":
      return mapped(within(text, longest.title, "標題"), (title) => ({ title }));
    case "authors":
      return mapped(parseAuthors(text), (authors) => ({ authors }));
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

export const clearEditedError = "改過的欄位還不能清空回到匯入的值，請寫上要的內容";

export function checkForm(initial: DetailsForm, form: DetailsForm, edited: ReadonlySet<PaperDetailName>): CheckedForm {
  const names: readonly PaperDetailName[] = ["title", "authors", "year", "venue", "doi", "abstract"];
  let edit: PaperDetailsEdit = {};
  const errors: DetailsErrors = {};
  for (const name of names) {
    const text = form[name].trim();
    if (text === initial[name].trim()) {
      continue;
    }
    if (text.length === 0) {
      if (edited.has(name)) {
        errors[name] = clearEditedError;
      }
      continue;
    }
    const parsed = parseDetail(name, text);
    if (parsed.ok) {
      edit = { ...edit, ...parsed.value };
    } else {
      errors[name] = parsed.error;
    }
  }
  return Object.keys(errors).length === 0 ? { ok: true, edit } : { ok: false, errors };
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
