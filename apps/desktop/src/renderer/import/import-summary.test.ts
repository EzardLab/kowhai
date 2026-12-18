import { describe, expect, it } from "vitest";
import { describeImport } from "./import-summary";

describe("describeImport", () => {
  it("names only the parts that happened", () => {
    expect(describeImport({ added: ["A", "B"], repeated: [], problems: [] })).toBe("新增 2 篇");
    expect(describeImport({ added: [], repeated: ["A"], problems: [{ where: "x", message: "bad" }] })).toBe(
      "新增 0 篇，1 篇已在書庫，1 筆無法讀取",
    );
    expect(describeImport({ added: [], repeated: ["A"], problems: [], folders: ["X（1 篇）", "X / Y（0 篇）"] })).toBe("新增 0 篇，1 篇已在書庫，放進 2 個資料夾");
    expect(
      describeImport({ added: ["A"], repeated: [], problems: [{ where: "A", message: "找不到 PDF" }], pdfs: { added: 3, missing: 1 } }),
    ).toBe("新增 1 篇，帶進 3 個 PDF，1 筆無法讀取");
    expect(describeImport({ added: [], repeated: ["A"], problems: [], pdfs: { added: 0, missing: 0 } })).toBe("新增 0 篇，1 篇已在書庫");
  });
});
