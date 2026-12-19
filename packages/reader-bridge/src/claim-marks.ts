import { anchorQuote, type Anchor, type PageLayout } from "./anchor";
import { storedToReader, type ReaderAnnotationInput } from "./convert";
import type { TextQuote } from "./quote";

export interface ClaimMark {
  readonly id: string;
  readonly page: number;
  readonly quote: TextQuote;
  readonly color: string;
  readonly comment: string;
  readonly authorName: string;
  readonly createdAt: string;
}

export interface ReadOnlyMark extends ReaderAnnotationInput {
  readonly readOnly: true;
}

export interface ClaimMarkSurface {
  readonly pageCount: () => Promise<number | undefined>;
  readonly pageLayout: (page: number) => Promise<PageLayout | undefined>;
  readonly setAnnotations: (annotations: readonly unknown[]) => void;
  readonly unsetAnnotations: (ids: readonly string[]) => void;
}

export interface ClaimMarks {
  readonly show: (claims: readonly ClaimMark[]) => Promise<ReadonlySet<string> | undefined>;
  readonly readerIdFor: (claimId: string) => string | undefined;
}

const readerIdPrefix = "kowhai-claim-";

export function isClaimReaderId(readerId: string): boolean {
  return readerId.startsWith(readerIdPrefix);
}

function markAt(claim: ClaimMark, anchor: Anchor): ReadOnlyMark {
  const mark = storedToReader(
    {
      id: `${readerIdPrefix}${claim.id}`,
      kind: "underline",
      page: anchor.page,
      rects: [...anchor.rects],
      quote: anchor.quote,
      color: claim.color,
      comment: claim.comment,
      authorId: "",
      createdAt: claim.createdAt,
      updatedAt: claim.createdAt,
    },
    claim.authorName,
  );
  return { ...mark, readOnly: true };
}

export function createClaimMarks(surface: ClaimMarkSurface): ClaimMarks {
  const anchors = new Map<string, Anchor>();
  const drawn = new Map<string, string>();
  let latest = 0;

  return {
    show: async (claims) => {
      latest += 1;
      const run = latest;
      const layouts = new Map<number, Promise<PageLayout | undefined>>();
      const layoutOf = (page: number): Promise<PageLayout | undefined> => {
        const known = layouts.get(page);
        if (known !== undefined) {
          return known;
        }
        const reading = surface.pageLayout(page);
        layouts.set(page, reading);
        return reading;
      };
      const pageCount = claims.length === 0 ? 0 : await surface.pageCount();
      if (pageCount === undefined) {
        return undefined;
      }
      const missing = new Set<string>();
      const marks: ReadOnlyMark[] = [];
      for (const claim of claims) {
        const anchor = anchors.get(claim.id) ?? (await anchorQuote(claim.quote, claim.page, pageCount, layoutOf));
        if (run !== latest) {
          return undefined;
        }
        if (anchor === undefined) {
          missing.add(claim.id);
        } else {
          anchors.set(claim.id, anchor);
          marks.push(markAt(claim, anchor));
        }
      }
      if (run !== latest) {
        return undefined;
      }
      const wanted = new Set(marks.map((mark) => mark.id));
      const gone = [...drawn.keys()].filter((id) => !wanted.has(id));
      const changed = marks.filter((mark) => drawn.get(mark.id) !== JSON.stringify(mark));
      if (gone.length > 0) {
        surface.unsetAnnotations(gone);
      }
      if (changed.length > 0) {
        surface.setAnnotations(changed);
      }
      for (const id of gone) {
        drawn.delete(id);
      }
      for (const mark of changed) {
        drawn.set(mark.id, JSON.stringify(mark));
      }
      return missing;
    },
    readerIdFor: (claimId) => {
      const readerId = `${readerIdPrefix}${claimId}`;
      return drawn.has(readerId) ? readerId : undefined;
    },
  };
}
