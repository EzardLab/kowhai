import { getJob, getPaper, listPapers, type AnyPaperCandidate, type Library } from "@kowhai/core";
import { paperFinder } from "@kowhai/importer";

export interface CandidateMarks {
  readonly source?: string;
  readonly inLibrary?: boolean;
}

function sourceTitle(library: Library, jobId: string): string | undefined {
  const job = getJob(library, jobId);
  if (job?.kind !== "find-papers" || job.paperIds.length !== 1) {
    return undefined;
  }
  const [paperId] = job.paperIds;
  const title = paperId === undefined ? undefined : getPaper(library, paperId)?.csl.title.trim();
  return title === undefined ? "已不在書庫的論文" : title === "" ? "未命名論文" : title;
}

export function candidateMarks(library: Library): (candidate: AnyPaperCandidate) => CandidateMarks {
  const find = paperFinder(listPapers(library));
  return (candidate) => {
    const source = sourceTitle(library, candidate.jobId);
    const inLibrary = candidate.state === "pending" && (find(candidate) ?? find({ csl: candidate.csl })) !== undefined;
    return { ...(source === undefined ? {} : { source }), ...(inLibrary ? { inLibrary } : {}) };
  };
}
