import { describe, expect, it } from "vitest";
import { samplePapers } from "./sample-library";

describe("sample library", () => {
  it("shows the five papers from the design page", () => {
    expect(
      samplePapers.map((paper) => [paper.title, paper.authors, paper.venue, paper.year, paper.tags.join("|"), paper.personCount, paper.agentCount, paper.pendingCount]),
    ).toEqual([
      ["反應器數位分身的降階模型：回顧與展望", "李明, 金秀賢", "Nucl. Eng. Des.", 2024, "數位分身|ROM", 6, 14, 3],
      ["Coupled CFD and system codes for lead-cooled fast reactors", "W. Ma, P. Olsson", "Ann. Nucl. Energy", 2026, "CFD", 2, 5, 0],
      ["Physics-informed neural networks for transient thermal-hydraulics", "S. Chen, R. Singh", "arXiv 2409.01234", 2025, "PINN", 0, 8, 4],
      ["鉛鉍共晶冷卻劑的腐蝕與氧控制", "王志遠", "核子科學", 2023, "鉛冷快堆", 11, 0, 0],
      ["Uncertainty quantification for reduced-order reactor models", "A. Rossi, J. Park", "J. Comput. Phys.", 2025, "UQ|ROM", 3, 6, 0],
    ]);
    expect(samplePapers[0]?.doi).toBe("10.1016/j.nucengdes.2024.113201");
  });
});
