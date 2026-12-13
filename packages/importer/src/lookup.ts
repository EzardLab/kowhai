import { parseJson } from "@kowhai/core";
import { z } from "zod";
import { cleanCslItem, type ImportedPaper } from "./csl";
import type { HttpGet } from "./http";
import { arxivDoi, normalizeArxivId, normalizeDoi } from "./identifiers";

export type LookupError = "invalid-id" | "not-found" | "network" | "bad-response";

export type LookupResult =
  | { readonly ok: true; readonly paper: ImportedPaper }
  | { readonly ok: false; readonly error: LookupError; readonly message: string };

export interface MetadataLookup {
  byDoi(doi: string): Promise<LookupResult>;
  byArxivId(arxivId: string): Promise<LookupResult>;
}

export const cslAccept = "application/vnd.citationstyles.csl+json";

export function doiUrl(doi: string): string {
  return `https://doi.org/${doi.split("/").map(encodeURIComponent).join("/")}`;
}

const anyJson = z.unknown();

function fail(error: LookupError, message: string): LookupResult {
  return { ok: false, error, message };
}

async function fetchCsl(http: HttpGet, doi: string): Promise<LookupResult> {
  let response;
  try {
    response = await http(doiUrl(doi), { accept: cslAccept });
  } catch (error) {
    return fail("network", `Could not reach doi.org: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  if (response.status === 404) {
    return fail("not-found", `No record for DOI ${doi}`);
  }
  if (response.status < 200 || response.status >= 300) {
    return fail("bad-response", `doi.org answered ${response.status} for ${doi}`);
  }
  if (!/json/i.test(response.contentType)) {
    return fail("bad-response", `doi.org sent ${response.contentType || "no content type"} instead of CSL JSON for ${doi}`);
  }
  const parsed = parseJson(anyJson, response.body);
  if (!parsed.ok) {
    return fail("bad-response", `doi.org sent unreadable JSON for ${doi}`);
  }
  const cleaned = cleanCslItem(parsed.value);
  if (!cleaned.ok) {
    return fail("bad-response", `${cleaned.message} in the record for ${doi}`);
  }
  return { ok: true, paper: cleaned.paper };
}

export function createMetadataLookup(http: HttpGet): MetadataLookup {
  return {
    async byDoi(input) {
      const doi = normalizeDoi(input);
      if (doi === undefined) {
        return fail("invalid-id", `${input} is not a DOI`);
      }
      return fetchCsl(http, doi);
    },
    async byArxivId(input) {
      const normalized = normalizeArxivId(input);
      if (normalized === undefined) {
        return fail("invalid-id", `${input} is not an arXiv id`);
      }
      const result = await fetchCsl(http, arxivDoi(normalized.arxivId));
      if (!result.ok) {
        return result.error === "not-found" ? fail("not-found", `No arXiv paper ${normalized.arxivId}`) : result;
      }
      return { ok: true, paper: { ...result.paper, arxivId: normalized.arxivId } };
    },
  };
}
