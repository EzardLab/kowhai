import { describe, expect, it } from "vitest";
import { askPrompt, isControlCharacter, maxQuoteLength, readyToType } from "./ask-prompt";

const ask = { paperId: "6f1c2b9e-0000-4000-8000-000000000001", title: "Digital twins\nfor reactors", page: 2, quote: "People and agents\nread papers together." };

describe("askPrompt", () => {
  it("names the paper and its library id, gives the page, quotes the words and points at kowhai-library", () => {
    const prompt = askPrompt(ask);
    expect(prompt).toContain("「Digital twins for reactors」");
    expect(prompt).toContain("6f1c2b9e-0000-4000-8000-000000000001");
    expect(prompt).toContain("第 3 頁");
    expect(prompt).toContain("「People and agents read papers together.」");
    expect(prompt).toContain("kowhai-library");
    expect(prompt).toContain("KOWHAI.md");
  });

  it("stays on one line and ends where the person types the question, so nothing is sent for them", () => {
    const prompt = askPrompt(ask);
    expect(prompt).not.toContain("\n");
    expect(prompt).not.toContain("\r");
    expect(prompt.endsWith("我的問題：")).toBe(true);
  });

  it("drops control characters a PDF could carry into the terminal", () => {
    const prompt = askPrompt({ ...ask, title: "T\u001b[201~itle", quote: "a\u0007b\u009bc\rd" });
    expect(Array.from(prompt).filter(isControlCharacter)).toEqual([]);
    expect(prompt).toContain("「T[201~itle」");
    expect(prompt).toContain("「abc d」");
  });

  it("shortens a long quote, since the agent can read the rest", () => {
    const prompt = askPrompt({ ...ask, quote: "字".repeat(maxQuoteLength + 50) });
    expect(prompt).toContain(`「${"字".repeat(maxQuoteLength)}…」`);
  });
});

describe("readyToType", () => {
  it("waits until the agent has drawn something and gone quiet", () => {
    expect(readyToType({ startedAt: 0, lastOutputAt: null, now: 1_000 })).toBe(false);
    expect(readyToType({ startedAt: 0, lastOutputAt: 900, now: 1_000 })).toBe(false);
    expect(readyToType({ startedAt: 0, lastOutputAt: 900, now: 2_000 })).toBe(true);
  });

  it("types anyway after a long wait, so a busy agent still gets the question", () => {
    expect(readyToType({ startedAt: 0, lastOutputAt: 14_900, now: 15_000 })).toBe(true);
    expect(readyToType({ startedAt: 0, lastOutputAt: null, now: 15_000 })).toBe(true);
  });
});
