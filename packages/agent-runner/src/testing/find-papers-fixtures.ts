import { fileURLToPath } from "node:url";
import type { LookedUpPaper, PaperLookup, PaperLookupResult } from "../find-papers-job";

export const findPapersStream = fileURLToPath(new URL("../../test/fixtures/find-papers/synthetic-loop-twin.jsonl", import.meta.url));

const records: Readonly<Record<string, LookedUpPaper>> = {
  "doi:10.5555/kowhai.synthetic.1": { csl: { type: "article-journal", title: "A reduced-order digital twin of a heated test loop", DOI: "10.5555/kowhai.synthetic.1" }, doi: "10.5555/kowhai.synthetic.1" },
  "doi:10.5555/kowhai.synthetic.3": { csl: { type: "article-journal", title: "Sensor validation for reactor monitoring", DOI: "10.5555/kowhai.synthetic.3" }, doi: "10.5555/kowhai.synthetic.3" },
  "arxiv:2405.99901": { csl: { type: "article", title: "Physics-informed surrogates for natural circulation loops" }, arxivId: "2405.99901" },
  "arxiv:2406.99902": { csl: { type: "article", title: "Uncertainty in loop twins" }, arxivId: "2406.99902" },
};

export interface FakeLookup extends PaperLookup {
  readonly calls: string[];
}

export function fakeLookup(): FakeLookup {
  const calls: string[] = [];
  const answer = (key: string): Promise<PaperLookupResult> => {
    calls.push(key);
    const record = records[key];
    return Promise.resolve(record === undefined ? { ok: false, error: "not-found", message: `No record for ${key}` } : { ok: true, paper: record });
  };
  return {
    calls,
    byDoi: (doi) => answer(`doi:${doi.toLowerCase()}`),
    byArxivId: (arxivId) => answer(`arxiv:${arxivId}`),
  };
}
