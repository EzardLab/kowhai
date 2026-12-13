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

export const samplePapers: readonly LibraryPaper[] = [
  {
    id: "sample-rom-review",
    title: "反應器數位分身的降階模型：回顧與展望",
    authors: "李明, 金秀賢",
    venue: "Nucl. Eng. Des.",
    year: 2024,
    doi: "10.1016/j.nucengdes.2024.113201",
    tags: ["數位分身", "ROM"],
    personCount: 6,
    agentCount: 14,
    pendingCount: 3,
  },
  {
    id: "sample-coupled-cfd",
    title: "Coupled CFD and system codes for lead-cooled fast reactors",
    authors: "W. Ma, P. Olsson",
    venue: "Ann. Nucl. Energy",
    year: 2026,
    tags: ["CFD"],
    personCount: 2,
    agentCount: 5,
    pendingCount: 0,
  },
  {
    id: "sample-pinn",
    title: "Physics-informed neural networks for transient thermal-hydraulics",
    authors: "S. Chen, R. Singh",
    venue: "arXiv 2409.01234",
    year: 2025,
    tags: ["PINN"],
    personCount: 0,
    agentCount: 8,
    pendingCount: 4,
  },
  {
    id: "sample-lbe",
    title: "鉛鉍共晶冷卻劑的腐蝕與氧控制",
    authors: "王志遠",
    venue: "核子科學",
    year: 2023,
    tags: ["鉛冷快堆"],
    personCount: 11,
    agentCount: 0,
    pendingCount: 0,
  },
  {
    id: "sample-uq",
    title: "Uncertainty quantification for reduced-order reactor models",
    authors: "A. Rossi, J. Park",
    venue: "J. Comput. Phys.",
    year: 2025,
    tags: ["UQ", "ROM"],
    personCount: 3,
    agentCount: 6,
    pendingCount: 0,
  },
];
