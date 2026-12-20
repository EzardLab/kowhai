import { useEffect, useState } from "react";
import type { PdfTextSearchResults, SearchHit } from "../../shared/search";
import type { PdfSearchState } from "../search/search-view";

export interface SearchState {
  readonly hits: readonly SearchHit[];
  readonly searching: boolean;
  readonly pdf: PdfSearchState;
  readonly error: string | null;
}

interface Answer<T> {
  readonly query: string;
  readonly value: T;
}

const none: readonly SearchHit[] = [];
const idle: SearchState = { hits: none, searching: false, pdf: { kind: "idle" }, error: null };

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useSearch(query: string, delayMs = 120): SearchState {
  const wanted = query.trim();
  const [library, setLibrary] = useState<Answer<readonly SearchHit[]> | null>(null);
  const [pdf, setPdf] = useState<Answer<PdfTextSearchResults | null> | null>(null);
  const [error, setError] = useState<Answer<string> | null>(null);

  useEffect(() => {
    if (wanted === "") {
      return undefined;
    }
    let active = true;
    const search = window.kowhai.search;
    const timer = window.setTimeout(() => {
      search.library(wanted).then(
        (results) => {
          if (active) {
            setLibrary({ query: wanted, value: results.hits });
          }
        },
        (reason: unknown) => {
          if (active) {
            setError({ query: wanted, value: message(reason) });
          }
        },
      );
      search.pdfText(wanted).then(
        (results) => {
          if (active) {
            setPdf({ query: wanted, value: results });
          }
        },
        () => {
          if (active) {
            setPdf({ query: wanted, value: null });
          }
        },
      );
    }, delayMs);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [wanted, delayMs]);

  if (wanted === "") {
    return idle;
  }
  const pdfNow = pdf?.query === wanted ? pdf.value : undefined;
  const libraryHits = library?.value ?? none;
  return {
    hits: pdfNow === undefined || pdfNow === null ? libraryHits : [...libraryHits, ...pdfNow.hits],
    searching: library?.query !== wanted && error?.query !== wanted,
    pdf: pdfNow === undefined ? { kind: "searching" } : pdfNow === null ? { kind: "failed" } : { kind: "done", searched: pdfNow.searched, skipped: pdfNow.skipped },
    error: error?.query === wanted ? error.value : null,
  };
}
