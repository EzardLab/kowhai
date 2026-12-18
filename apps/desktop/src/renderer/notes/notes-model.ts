import type { Annotation, AnyClaim, Claim, Paper } from "@kowhai/core";
import type { JSONContent } from "@tiptap/core";

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function familyNames(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const names: string[] = [];
  for (const person of value) {
    if (typeof person === "object" && person !== null) {
      const name = text(Reflect.get(person, "family")) ?? text(Reflect.get(person, "literal"));
      if (name !== undefined) {
        names.push(name);
      }
    }
  }
  return names;
}

function issuedYear(value: unknown): number | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const parts: unknown = Reflect.get(value, "date-parts");
  if (!Array.isArray(parts)) {
    return undefined;
  }
  const first: unknown = parts[0];
  const year: unknown = Array.isArray(first) ? first[0] : undefined;
  return typeof year === "number" ? year : typeof year === "string" && /^\d{4}$/.test(year) ? Number(year) : undefined;
}

export function paperByline(paper: Paper): string {
  const names = familyNames(paper.csl["author"]);
  const authors = names.length === 0 ? undefined : names.length > 2 ? `${names[0] ?? ""} 等` : names.join("、");
  const year = issuedYear(paper.csl["issued"]);
  return [authors, year === undefined ? undefined : String(year)].filter((part) => part !== undefined).join(" · ");
}

export function pageLabel(page: number): string {
  return `第 ${String(page + 1)} 頁`;
}

export function annotationText(annotation: Annotation): string {
  return text(annotation.quote?.exact) ?? text(annotation.comment) ?? `${pageLabel(annotation.page)}的標註`;
}

export function annotationQuoteContent(annotation: Annotation): JSONContent {
  return {
    type: "annotationQuote",
    attrs: { annotationId: annotation.id, page: annotation.page },
    content: [{ type: "text", text: annotationText(annotation) }],
  };
}

export function claimQuoteContent(claim: AnyClaim): JSONContent {
  return {
    type: "claimQuote",
    attrs: { claimId: claim.id, page: claim.page },
    content: [{ type: "text", text: claim.text.trim() }],
  };
}

export interface QuotableClaims {
  readonly confirmed: readonly Claim<"verified">[];
  readonly waiting: number;
}

export function quotableClaims(claims: readonly AnyClaim[]): QuotableClaims {
  const confirmed: Claim<"verified">[] = [];
  let waiting = 0;
  for (const claim of claims) {
    if (claim.state === "verified") {
      confirmed.push(claim);
    } else if (claim.state === "pending") {
      waiting += 1;
    }
  }
  return { confirmed, waiting };
}
