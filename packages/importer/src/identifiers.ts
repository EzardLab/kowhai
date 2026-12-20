export type Identifier =
  | { readonly kind: "doi"; readonly doi: string }
  | { readonly kind: "arxiv"; readonly arxivId: string; readonly version?: number };

export const doiPattern = /^10\.\d{4,9}\/\S+$/;
export const arxivIdPattern = /^(\d{4}\.\d{4,5}|[a-z-]+(\.[A-Z]{2})?\/\d{7})$/;

const arxivDoiPrefix = "10.48550/arxiv.";
const doiPrefixes = /^(?:doi:\s*|https?:\/\/(?:dx\.|www\.)?doi\.org\/)/i;
const arxivPrefixes = /^(?:arxiv:\s*|https?:\/\/(?:www\.|export\.)?arxiv\.org\/(?:abs|pdf)\/)/i;
const arxivBody = /^(\d{4}\.\d{4,5}|[a-zA-Z-]+(?:\.[A-Za-z]{2})?\/\d{7})(?:v(\d+))?(?:\.pdf)?$/;
const trailingPunctuation = /[.,;:'"\]}>]+$/;

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function trimUnbalancedClose(value: string): string {
  let result = value;
  for (;;) {
    const stripped = result.replace(trailingPunctuation, "");
    const opens = (stripped.match(/\(/g) ?? []).length;
    const closes = (stripped.match(/\)/g) ?? []).length;
    const next = stripped.endsWith(")") && closes > opens ? stripped.slice(0, -1) : stripped;
    if (next === result) {
      return result;
    }
    result = next;
  }
}

export function cleanDoi(input: string): string | undefined {
  const withoutPrefix = decode(input.trim()).replace(doiPrefixes, "").trim();
  const doi = trimUnbalancedClose(withoutPrefix);
  return doiPattern.test(doi) ? doi : undefined;
}

export function normalizeDoi(input: string): string | undefined {
  return cleanDoi(input)?.toLowerCase();
}

function canonicalArchive(id: string): string {
  const slash = id.indexOf("/");
  if (slash < 0) {
    return id;
  }
  const [archive = "", subject] = id.slice(0, slash).split(".");
  const name = subject === undefined ? archive.toLowerCase() : `${archive.toLowerCase()}.${subject.toUpperCase()}`;
  return `${name}${id.slice(slash)}`;
}

export function normalizeArxivId(input: string): { readonly arxivId: string; readonly version?: number } | undefined {
  const body = trimUnbalancedClose(input.trim().replace(arxivPrefixes, "").trim());
  const match = arxivBody.exec(body);
  if (match === null) {
    return undefined;
  }
  const arxivId = canonicalArchive(match[1] ?? "");
  if (!arxivIdPattern.test(arxivId)) {
    return undefined;
  }
  const version = match[2];
  return version === undefined ? { arxivId } : { arxivId, version: Number(version) };
}

export function arxivDoi(arxivId: string): string {
  return `${arxivDoiPrefix}${arxivId.toLowerCase()}`;
}

export function arxivIdFromDoi(doi: string): string | undefined {
  const normalized = normalizeDoi(doi);
  if (normalized === undefined || !normalized.startsWith(arxivDoiPrefix)) {
    return undefined;
  }
  return normalizeArxivId(normalized.slice(arxivDoiPrefix.length))?.arxivId;
}

export function parseIdentifier(input: string): Identifier | undefined {
  const doi = normalizeDoi(input);
  if (doi !== undefined) {
    const fromDoi = arxivIdFromDoi(doi);
    return fromDoi === undefined ? { kind: "doi", doi } : { kind: "arxiv", arxivId: fromDoi };
  }
  const arxiv = normalizeArxivId(input);
  return arxiv === undefined ? undefined : { kind: "arxiv", ...arxiv };
}

const doiInText = /\b10\.\d{4,9}\/[^\s"<>]{1,300}/g;
const arxivInText = /(?:arxiv:\s*|arxiv\.org\/(?:abs|pdf)\/)(\d{4}\.\d{4,5}(?:v\d+)?|[a-zA-Z-]+(?:\.[A-Za-z]{2})?\/\d{7}(?:v\d+)?)/gi;

interface FoundAt {
  readonly at: number;
  readonly identifier: Identifier | undefined;
}

function identifiersAt(text: string): { readonly arxiv: FoundAt[]; readonly doi: FoundAt[] } {
  return {
    arxiv: [...text.matchAll(arxivInText)].map((match) => ({ at: match.index, identifier: parseIdentifier(`arXiv:${match[1] ?? ""}`) })),
    doi: [...text.matchAll(doiInText)].map((match) => ({ at: match.index, identifier: parseIdentifier(match[0]) })),
  };
}

function unique(found: readonly FoundAt[]): Identifier[] {
  const result: Identifier[] = [];
  const seen = new Set<string>();
  for (const { identifier } of found) {
    if (identifier === undefined) {
      continue;
    }
    const key = identifier.kind === "doi" ? `doi:${identifier.doi}` : `arxiv:${identifier.arxivId}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(identifier);
    }
  }
  return result;
}

export function findIdentifiers(text: string): Identifier[] {
  const { arxiv, doi } = identifiersAt(text);
  return unique([...arxiv, ...doi]);
}

export function findIdentifiersInOrder(text: string): Identifier[] {
  const { arxiv, doi } = identifiersAt(text);
  return unique([...arxiv, ...doi].sort((left, right) => left.at - right.at));
}
