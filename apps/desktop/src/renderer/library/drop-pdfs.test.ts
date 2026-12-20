import { describe, expect, it } from "vitest";
import {
  carriesFiles,
  dropProgress,
  failedLine,
  filedLine,
  isPdf,
  overlayText,
  reportLine,
  skippedMessage,
  splitDrop,
  waitingLine,
  type DropLine,
} from "./drop-pdfs";

const line = waitingLine("1", "paper.pdf");

describe("carriesFiles", () => {
  it("is true only for a drag that holds files from outside", () => {
    expect(carriesFiles(["Files"])).toBe(true);
    expect(carriesFiles(["application/x-kowhai-papers"])).toBe(false);
    expect(carriesFiles([])).toBe(false);
  });
});

describe("splitDrop", () => {
  it("keeps PDFs by type or by name and names the rest", () => {
    const files = [
      { name: "a.pdf", type: "application/pdf" },
      { name: "B.PDF", type: "" },
      { name: "notes.txt", type: "text/plain" },
      { name: "figure.png", type: "image/png" },
    ];
    expect(isPdf({ name: "a.pdf", type: "" })).toBe(true);
    expect(isPdf({ name: "a.pdf.zip", type: "application/zip" })).toBe(false);
    const split = splitDrop(files);
    expect(split.pdfs.map((file) => file.name)).toEqual(["a.pdf", "B.PDF"]);
    expect(split.skipped).toEqual(["notes.txt", "figure.png"]);
  });
});

describe("skippedMessage", () => {
  it("says nothing when every file was a PDF", () => {
    expect(skippedMessage([])).toBeNull();
  });

  it("names the files it skipped", () => {
    expect(skippedMessage(["notes.txt", "figure.png"])).toBe("略過 2 個不是 PDF 的檔案：notes.txt、figure.png");
  });
});

describe("reportLine", () => {
  it("marks a paper looked up by its DOI as added", () => {
    expect(reportLine(line, { added: ["Deep learning"], repeated: [], problems: [], paperIds: ["p1"] })).toEqual({
      ...line,
      state: "added",
      detail: "已加入「Deep learning」",
    });
  });

  it("says when the title came from the file name", () => {
    const done = reportLine(line, { added: ["paper"], repeated: [], problems: [], paperIds: ["p1"], titleGuessedFrom: "file-name" });
    expect(done.state).toBe("added");
    expect(done.detail).toBe("已加入「paper」。前幾頁找不到 DOI 或 arXiv 編號，先用檔名當標題");
  });

  it("says when the title came from the PDF's own metadata", () => {
    const done = reportLine(line, { added: ["Kowhai sample paper"], repeated: [], problems: [], paperIds: ["p1"], titleGuessedFrom: "pdf-metadata" });
    expect(done.state).toBe("added");
    expect(done.detail).toBe("已加入「Kowhai sample paper」。前幾頁找不到 DOI 或 arXiv 編號，先用 PDF 檔內記的標題");
  });

  it("marks a PDF already in the library", () => {
    expect(reportLine(line, { added: [], repeated: ["Deep learning"], problems: [], paperIds: ["p1"] })).toEqual({
      ...line,
      state: "repeated",
      detail: "已在書庫：「Deep learning」",
    });
  });

  it("marks a problem as failed with why", () => {
    expect(reportLine(line, { added: [], repeated: [], problems: [{ where: "paper.pdf", message: "無法讀取這個 PDF：bad xref" }] })).toEqual({
      ...line,
      state: "failed",
      detail: "無法讀取這個 PDF：bad xref",
    });
    expect(reportLine(line, { added: [], repeated: [], problems: [{ where: "Deep learning", message: "書庫裡這篇已經有另一個 PDF，沒有換掉它" }] }).detail).toBe(
      "「Deep learning」：書庫裡這篇已經有另一個 PDF，沒有換掉它",
    );
    expect(reportLine(line, { added: [], repeated: [], problems: [] }).state).toBe("failed");
  });
});

describe("failedLine", () => {
  it("explains an error thrown on the way", () => {
    expect(failedLine(line, new Error("disk full"))).toEqual({ ...line, state: "failed", detail: "沒有加入：disk full" });
  });
});

describe("filedLine", () => {
  it("adds the folder it went into", () => {
    const added: DropLine = { ...line, state: "added", detail: "已加入「Deep learning」" };
    expect(filedLine(added, "Reading list", { ok: true, id: "c1" }).detail).toBe("已加入「Deep learning」，放進「Reading list」");
  });

  it("keeps the paper added but says the folder failed", () => {
    const added: DropLine = { ...line, state: "added", detail: "已加入「Deep learning」" };
    const filed = filedLine(added, "Reading list", { ok: false, message: "沒有這個資料夾" });
    expect(filed.state).toBe("added");
    expect(filed.detail).toBe("已加入「Deep learning」；沒有放進「Reading list」：沒有這個資料夾");
  });
});

describe("dropProgress", () => {
  it("counts while working", () => {
    const lines: DropLine[] = [
      { ...waitingLine("1", "a.pdf"), state: "added", detail: "" },
      { ...waitingLine("2", "b.pdf"), state: "adding", detail: "" },
      waitingLine("3", "c.pdf"),
    ];
    expect(dropProgress(lines)).toBe("正在加入第 2 個 PDF，共 3 個");
  });

  it("sums up when done", () => {
    const lines: DropLine[] = [
      { ...waitingLine("1", "a.pdf"), state: "added", detail: "" },
      { ...waitingLine("2", "b.pdf"), state: "repeated", detail: "" },
      { ...waitingLine("3", "c.pdf"), state: "failed", detail: "" },
      { ...waitingLine("4", "d.pdf"), state: "added", detail: "" },
    ];
    expect(dropProgress(lines)).toBe("加入 2 篇，1 篇已在書庫，1 個沒有加入");
    expect(dropProgress([{ ...waitingLine("1", "a.pdf"), state: "repeated", detail: "" }])).toBe("加入 0 篇，1 篇已在書庫");
    expect(dropProgress([])).toBe("沒有可加入的 PDF");
  });
});

describe("overlayText", () => {
  it("names the folder under the pointer", () => {
    expect(overlayText(null)).toBe("放開來把 PDF 加入書庫");
    expect(overlayText("Reading list / This week")).toBe("放開來把 PDF 加入「Reading list / This week」");
  });
});
