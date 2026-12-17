import type { CslItem } from "@kowhai/core";
import type { LibraryPaperRecord } from "../../shared/bridge";
import { libraryPapers, type CoreLibraryData } from "./from-core";
import type { LibraryPaper } from "./papers";

interface SampleSpec {
  readonly id: string;
  readonly csl: CslItem;
  readonly doi?: string;
  readonly arxivId?: string;
  readonly referenceOnly?: boolean;
  readonly notes: number;
  readonly verified: number;
  readonly pending: number;
}

type CslName = { literal: string } | { given: string; family: string };

const journal = (title: string, author: CslName[], venue: string | undefined, year: number, keyword: string): CslItem => ({
  type: "article-journal",
  title,
  author,
  ...(venue === undefined ? {} : { "container-title": venue }),
  issued: { "date-parts": [[year]] },
  keyword,
});

const specs: readonly SampleSpec[] = [
  {
    id: "sample-rom-review",
    csl: journal("反應器數位分身的降階模型：回顧與展望", [{ literal: "李明" }, { literal: "金秀賢" }], "Nucl. Eng. Des.", 2024, "數位分身, ROM"),
    doi: "10.1016/j.nucengdes.2024.113201",
    notes: 6,
    verified: 11,
    pending: 3,
  },
  {
    id: "sample-coupled-cfd",
    csl: journal(
      "Coupled CFD and system codes for lead-cooled fast reactors",
      [{ given: "W.", family: "Ma" }, { given: "P.", family: "Olsson" }],
      "Ann. Nucl. Energy",
      2026,
      "CFD",
    ),
    notes: 2,
    verified: 5,
    pending: 0,
  },
  {
    id: "sample-pinn",
    csl: journal(
      "Physics-informed neural networks for transient thermal-hydraulics",
      [{ given: "S.", family: "Chen" }, { given: "R.", family: "Singh" }],
      undefined,
      2025,
      "PINN",
    ),
    arxivId: "2409.01234",
    referenceOnly: true,
    notes: 0,
    verified: 4,
    pending: 4,
  },
  {
    id: "sample-lbe",
    csl: journal("鉛鉍共晶冷卻劑的腐蝕與氧控制", [{ literal: "王志遠" }], "核子科學", 2023, "鉛冷快堆"),
    notes: 11,
    verified: 0,
    pending: 0,
  },
  {
    id: "sample-uq",
    csl: journal(
      "Uncertainty quantification for reduced-order reactor models",
      [{ given: "A.", family: "Rossi" }, { given: "J.", family: "Park" }],
      "J. Comput. Phys.",
      2025,
      "UQ, ROM",
    ),
    notes: 3,
    verified: 6,
    pending: 0,
  },
];

const times = <T>(count: number, make: () => T): readonly T[] => Array.from({ length: count }, make);

export const sampleLibrary: CoreLibraryData = {
  papers: specs.map(
    (spec): LibraryPaperRecord => ({
      id: spec.id,
      csl: spec.csl,
      hasPdf: spec.referenceOnly !== true,
      ...(spec.doi === undefined ? {} : { doi: spec.doi }),
      ...(spec.arxivId === undefined ? {} : { arxivId: spec.arxivId }),
    }),
  ),
  annotations: specs.flatMap((spec) => times(spec.notes, () => ({ paperId: spec.id }))),
  claims: specs.flatMap((spec) => [
    ...times(spec.verified, () => ({ paperId: spec.id, state: "verified" as const })),
    ...times(spec.pending, () => ({ paperId: spec.id, state: "pending" as const })),
  ]),
  collections: [
    { id: "sample-thermal", name: "熱流", paperIds: ["sample-coupled-cfd", "sample-lbe"] },
    { id: "sample-thermal-lbe", name: "鉛鉍冷卻", parentId: "sample-thermal", paperIds: ["sample-lbe"] },
    { id: "sample-ml", name: "機器學習", paperIds: ["sample-pinn", "sample-rom-review", "sample-uq"] },
  ],
};

export const samplePapers: readonly LibraryPaper[] = libraryPapers(sampleLibrary);
