import { addAnnotation, addPaper, listPapers, type CslItem, type Library, type Member, type NewAnnotation } from "@kowhai/core";

export const sampleLibraryEnv = "KOWHAI_SAMPLE_LIBRARY";

interface Sample {
  readonly csl: CslItem;
  readonly doi: string;
  readonly marks: readonly { readonly page: number; readonly exact: string; readonly comment: string }[];
}

const samples: readonly Sample[] = [
  {
    csl: { type: "article-journal", title: "Digital twins for pressurized water reactor cores", author: [{ family: "Lin", given: "Mei" }], issued: { "date-parts": [[2025]] } },
    doi: "10.1016/j.anucene.2025.111234",
    marks: [
      { page: 1, exact: "the twin tracks the core power distribution within 1.5 percent", comment: "誤差界線，跟我們的模擬比" },
      { page: 4, exact: "measurement noise dominates below 10 percent power", comment: "" },
    ],
  },
  {
    csl: { type: "article-journal", title: "Physics-informed neural networks for coolant flow", author: [{ family: "Chen", given: "Wei" }], issued: { "date-parts": [[2024]] } },
    doi: "10.1016/j.nucengdes.2024.113001",
    marks: [{ page: 2, exact: "the loss adds the continuity residual at 4096 collocation points", comment: "" }],
  },
];

export function addSampleLibrary(library: Library, owner: Member): number {
  if (listPapers(library).length > 0) {
    return 0;
  }
  let added = 0;
  library.doc.transact(() => {
    for (const sample of samples) {
      const paper = addPaper(library, owner.id, { csl: sample.csl, doi: sample.doi });
      if (!paper.ok) {
        throw new Error(paper.message);
      }
      added += 1;
      for (const mark of sample.marks) {
        const input: NewAnnotation = {
          paperId: paper.value.id,
          kind: "highlight",
          page: mark.page,
          rects: [[72, 600, 520, 614]],
          quote: { exact: mark.exact, prefix: "", suffix: "" },
          color: "#F2B705",
          ...(mark.comment === "" ? {} : { comment: mark.comment }),
        };
        const annotation = addAnnotation(library, owner.id, input);
        if (!annotation.ok) {
          throw new Error(annotation.message);
        }
      }
    }
  });
  return added;
}
