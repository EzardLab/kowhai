import { describe, expect, it } from "vitest";
import { isCandidateList, type PaperCandidateView } from "../../shared/find-papers";
import { sourceLine } from "./candidate-marks";

const candidate: PaperCandidateView = { id: "c1", title: "Loop twins", authors: "", reason: "Fits.", state: "pending" };

describe("sourceLine", () => {
  it("names the paper a related-papers search started from", () => {
    expect(sourceLine({ ...candidate, source: "Sensor validation" })).toBe("與「Sensor validation」相關");
  });

  it("is empty for a paper found on a topic", () => {
    expect(sourceLine(candidate)).toBe("");
  });
});

describe("candidate list check", () => {
  it("accepts the source and the in-library mark and refuses other shapes", () => {
    expect(isCandidateList([{ ...candidate, source: "Sensor validation", inLibrary: true }])).toBe(true);
    expect(isCandidateList([{ ...candidate, inLibrary: "yes" }])).toBe(false);
    expect(isCandidateList([{ ...candidate, source: 3 }])).toBe(false);
  });
});
