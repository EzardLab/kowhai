import { describe, expect, it } from "vitest";
import { annotationColorFor, describeAnnotation } from "./annotation-view";

describe("annotationColorFor", () => {
  it("maps zotero/reader's colours to the annotation tokens", () => {
    expect(annotationColorFor("#ffd400")).toBe("anno-gold");
    expect(annotationColorFor("#FF6666")).toBe("anno-red");
    expect(annotationColorFor("#5fb236")).toBe("anno-green");
    expect(annotationColorFor("#2ea8e5")).toBe("anno-blue");
    expect(annotationColorFor("#a28ae5")).toBe("anno-purple");
    expect(annotationColorFor("#aaaaaa")).toBe("anno-gray");
  });

  it("uses gold for a colour it does not know", () => {
    expect(annotationColorFor("#123456")).toBe("anno-gold");
    expect(annotationColorFor("")).toBe("anno-gold");
  });
});

describe("describeAnnotation", () => {
  it("names the kind and the page in Traditional Chinese and keeps the quote", () => {
    expect(describeAnnotation({ type: "highlight", pageLabel: "1", text: "People and agents read" })).toEqual({
      kind: "螢光標記",
      page: "第 1 頁",
      quote: "People and agents read",
    });
  });

  it("says when there is no quoted text", () => {
    expect(describeAnnotation({ type: "ink", pageLabel: "iv" }).quote).toBe("（手繪，沒有文字）");
    expect(describeAnnotation({ type: "image", pageLabel: "2", text: "" }).quote).toBe("（圖片區域，沒有文字）");
  });
});
