export interface LibraryPaper {
  readonly id: string;
  readonly title: string;
  readonly authors: string;
  readonly venue?: string;
  readonly year?: number;
  readonly doi?: string;
  readonly tags: readonly string[];
  readonly personCount: number;
  readonly agentCount: number;
  readonly pendingCount: number;
}

export function summarizeLibrary(papers: readonly LibraryPaper[]): string {
  if (papers.length === 0) {
    return "還沒有論文";
  }
  const pending = papers.reduce((sum, each) => sum + each.pendingCount, 0);
  return pending === 0 ? `${papers.length} 篇` : `${papers.length} 篇，${pending} 筆 AI 擷取待確認`;
}

function searchableText(paper: LibraryPaper): string {
  return [paper.title, paper.authors, paper.venue ?? "", paper.doi ?? "", ...paper.tags].join("\n").toLowerCase();
}

export function matchPapers(papers: readonly LibraryPaper[], query: string): readonly LibraryPaper[] {
  const words = query.toLowerCase().split(/\s+/).filter((word) => word.length > 0);
  if (words.length === 0) {
    return papers;
  }
  return papers.filter((paper) => {
    const text = searchableText(paper);
    return words.every((word) => text.includes(word));
  });
}

