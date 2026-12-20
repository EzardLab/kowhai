import { describe, expect, it } from "vitest";
import type { LibraryPaper } from "./papers";
import { autoReadingAction, HandSetLog, noMatchLine, onlyUnread, readingLabel, readingOf, unreadLine } from "./reading-status";

const paper = (id: string, reading?: LibraryPaper["reading"]): LibraryPaper => ({
  id,
  title: id,
  authors: "作者不明",
  hasPdf: true,
  tags: [],
  personCount: 0,
  agentCount: 0,
  pendingCount: 0,
  ...(reading === undefined ? {} : { reading }),
});

describe("reading status in the library", () => {
  it("treats a paper with no status as unread", () => {
    expect(readingOf(paper("a"))).toBe("unread");
    expect(readingOf(paper("b", "read"))).toBe("read");
    expect([readingLabel("unread"), readingLabel("reading"), readingLabel("read")]).toEqual(["未讀", "閱讀中", "已讀"]);
  });

  it("keeps only unread papers when the filter is on", () => {
    const papers = [paper("a"), paper("b", "reading"), paper("c", "read"), paper("d", "unread")];
    expect(onlyUnread(papers, false)).toBe(papers);
    expect(onlyUnread(papers, true).map((each) => each.id)).toEqual(["a", "d"]);
  });

  it("says how many papers are unread", () => {
    expect(unreadLine([paper("a"), paper("b", "read")])).toBe("1 篇未讀");
    expect(unreadLine([paper("b", "read")])).toBe("沒有未讀的論文");
  });

  it("explains an empty list by the search and the unread filter", () => {
    expect(noMatchLine(" twins ", false)).toBe("沒有符合「twins」的論文。");
    expect(noMatchLine("", true)).toBe("這裡的論文都讀過或正在讀了。");
    expect(noMatchLine("twins", true)).toBe("沒有符合「twins」的未讀論文。");
  });
});

describe("autoReadingAction", () => {
  const fresh = { setByHand: false, markedRead: false };

  it("starts reading when the reader opens the paper", () => {
    expect(autoReadingAction("p1", { kind: "opened" }, fresh)).toEqual({ kind: "start", paperId: "p1" });
  });

  it("marks the paper read on reaching its last page", () => {
    expect(autoReadingAction("p1", { kind: "page", page: 8, pageCount: 10 }, fresh)).toBeUndefined();
    expect(autoReadingAction("p1", { kind: "page", page: 9, pageCount: 10 }, fresh)).toEqual({ kind: "set", paperId: "p1", status: "read" });
  });

  it("does not call a one-page paper read just for opening it", () => {
    expect(autoReadingAction("p1", { kind: "page", page: 0, pageCount: 1 }, fresh)).toBeUndefined();
    expect(autoReadingAction("p1", { kind: "page", page: 0, pageCount: 0 }, fresh)).toBeUndefined();
  });

  it("never overrides a status the person set by hand after opening the paper", () => {
    const byHand = { setByHand: true, markedRead: false };
    expect(autoReadingAction("p1", { kind: "page", page: 9, pageCount: 10 }, byHand)).toBeUndefined();
    expect(autoReadingAction("p1", { kind: "opened" }, byHand)).toBeUndefined();
  });

  it("marks a paper read once per opening", () => {
    expect(autoReadingAction("p1", { kind: "page", page: 9, pageCount: 10 }, { setByHand: false, markedRead: true })).toBeUndefined();
  });
});

describe("HandSetLog", () => {
  it("knows whether a paper was set by hand since a moment", () => {
    const log = new HandSetLog();
    const opened = log.now();
    expect(log.setSince("p1", opened)).toBe(false);
    log.mark("p2");
    expect(log.setSince("p1", opened)).toBe(false);
    log.mark("p1");
    expect(log.setSince("p1", opened)).toBe(true);
    const reopened = log.now();
    expect(log.setSince("p1", reopened)).toBe(false);
  });
});
