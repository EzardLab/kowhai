import type { RelatedSeed } from "@kowhai/agent-runner";
import { getPaper, type Library, type Paper } from "@kowhai/core";
import type { FindPapersReport } from "../shared/find-papers";
import { parseRelatedPaperId, relatedPapersChannel } from "../shared/related-papers";
import { yearOf, type FindPapersService } from "./find-papers-calls";

export interface RelatedHost {
  readonly library: Library;
  readonly readPaperFile: (sha256: string) => Promise<Uint8Array | undefined>;
}

export type ReadPages = (bytes: Uint8Array) => Promise<readonly string[]>;

export interface RelatedPapersCall {
  readonly channel: string;
  readonly parse: (input: unknown) => string | undefined;
  readonly run: (host: RelatedHost, paperId: string) => Promise<FindPapersReport>;
}

function textOf(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function personName(person: unknown): string | undefined {
  if (typeof person !== "object" || person === null) {
    return undefined;
  }
  const literal = textOf(Reflect.get(person, "literal"));
  if (literal !== undefined) {
    return literal;
  }
  const name = [textOf(Reflect.get(person, "given")), textOf(Reflect.get(person, "family"))].filter((part) => part !== undefined).join(" ");
  return name === "" ? undefined : name;
}

function authorNames(csl: Paper["csl"]): string[] {
  const authors = csl["author"];
  return Array.isArray(authors) ? authors.map(personName).filter((name) => name !== undefined) : [];
}

async function firstPage(host: RelatedHost, paper: Paper, readPages: ReadPages): Promise<string | undefined> {
  if (paper.sha256 === undefined) {
    return undefined;
  }
  try {
    const bytes = await host.readPaperFile(paper.sha256);
    return bytes === undefined ? undefined : textOf((await readPages(bytes))[0]);
  } catch {
    return undefined;
  }
}

export async function relatedSeed(host: RelatedHost, paperId: string, readPages: ReadPages): Promise<RelatedSeed | undefined> {
  const paper = getPaper(host.library, paperId);
  if (paper === undefined) {
    return undefined;
  }
  const year = yearOf(paper.csl);
  const text = textOf(paper.csl["abstract"]) ?? (await firstPage(host, paper, readPages));
  return {
    paperId,
    title: paper.csl.title,
    authors: authorNames(paper.csl),
    ...(year === undefined ? {} : { year }),
    ...(paper.doi === undefined ? {} : { doi: paper.doi }),
    ...(paper.arxivId === undefined ? {} : { arxivId: paper.arxivId }),
    ...(text === undefined ? {} : { text }),
  };
}

export function relatedPapersCall(service: FindPapersService, readPages: ReadPages): RelatedPapersCall {
  return {
    channel: relatedPapersChannel,
    parse: parseRelatedPaperId,
    run: async (host, paperId) => {
      const seed = await relatedSeed(host, paperId, readPages);
      if (seed === undefined) {
        return { ok: false, reason: "unknown", message: "書庫裡沒有這篇論文。" };
      }
      return service.startRelated(seed);
    },
  };
}
