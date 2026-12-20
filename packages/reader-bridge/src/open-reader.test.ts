import { describe, expect, it } from "vitest";
import { parseReaderAnnotations, type ReaderAnnotation } from "./annotation";
import type { AnnotationChange, AnnotationDraft, StoredAnnotation } from "./convert";
import type { PageLayout } from "./anchor";
import type { ReaderLocation } from "./boundaries/reader-window";
import { connectAnnotatedReader, type OpenReaderRequest, type ReaderHandle } from "./open-reader";
import type { AnnotationStore } from "./session";

const pageText = "Kowhai library. People and agents read papers together.";

const storedRow: StoredAnnotation = {
  id: "core-1",
  kind: "highlight",
  page: 0,
  rects: [[54, 445.6, 91.1, 455.4]],
  quote: { exact: "People and agents read", prefix: "Kowhai library. ", suffix: " papers together." },
  color: "#ffd400",
  comment: "",
  authorId: "m1",
  createdAt: "t",
  updatedAt: "t",
};

function fakeStore() {
  const rows = new Map<string, StoredAnnotation>([[storedRow.id, storedRow]]);
  let next = 1;
  const store: AnnotationStore = {
    add: (draft: AnnotationDraft) => {
      next += 1;
      const row: StoredAnnotation = { ...draft, id: `core-${String(next)}`, authorId: "m1", createdAt: "t", updatedAt: "t" };
      rows.set(row.id, row);
      return Promise.resolve(row);
    },
    update: (id: string, change: AnnotationChange) => {
      const row = rows.get(id);
      if (row === undefined) {
        return Promise.reject(new Error(`no ${id}`));
      }
      const updated = { ...row, ...change };
      rows.set(id, updated);
      return Promise.resolve(updated);
    },
    remove: (id: string) => {
      rows.delete(id);
      return Promise.resolve();
    },
  };
  return { store, rows };
}

const line = (str: string, y: number) => ({ str, hasEOL: true, x: 50, y, width: str.length * 5, height: 12 });

const layouts: readonly PageLayout[] = [
  { items: [line("Kowhai library.", 700)] },
  { items: [line("Front matter.", 700), line("Kowhai library. People and agents read papers together.", 690)] },
];

function fakeReader(pages: readonly PageLayout[]) {
  const shown: string[] = [];
  const navigated: ReaderLocation[] = [];
  const set: unknown[][] = [];
  const unset: string[][] = [];
  const opened: { request: OpenReaderRequest | undefined } = { request: undefined };
  const open = (request: OpenReaderRequest): ReaderHandle => {
    opened.request = request;
    return {
      setAnnotations: (annotations) => set.push([...annotations]),
      unsetAnnotations: (ids) => unset.push([...ids]),
      pageText: () => Promise.resolve(pageText),
      pageCount: () => Promise.resolve(pages.length),
      pageLayout: (page) => Promise.resolve(pages[page]),
      show: (readerId) => shown.push(readerId),
      navigate: (location) => navigated.push(location),
      setSpreadMode: () => undefined,
      openViewOptions: () => undefined,
      setSidebarOpen: () => undefined,
    };
  };
  return { open, shown, navigated, set, unset, opened };
}

const drawn = (id: string): ReaderAnnotation => {
  const [annotation] = parseReaderAnnotations([
    {
      id,
      type: "highlight",
      color: "#ffd400",
      sortIndex: "00000|000557|00336",
      pageLabel: "1",
      position: { pageIndex: 0, rects: [[54, 430, 91.1, 440]] },
      text: "Kowhai library",
      comment: "",
      tags: [],
      dateCreated: "2026-12-17T01:00:00.000Z",
      dateModified: "2026-12-17T01:00:00.000Z",
    },
  ]);
  if (annotation === undefined) {
    throw new Error("no annotation");
  }
  return annotation;
};

function connect(startAt?: { readonly storedId?: string; readonly page: number }, pages: readonly PageLayout[] = layouts) {
  const reader = fakeReader(pages);
  const { store, rows } = fakeStore();
  const changes: (readonly StoredAnnotation[])[] = [];
  const errors: unknown[] = [];
  const annotated = connectAnnotatedReader(reader.open, {
    pdf: new Uint8Array(),
    authorName: "Ezard",
    authorNameOf: () => "Ezard",
    stored: [storedRow],
    ...(startAt === undefined ? {} : { startAt }),
    store,
    onChange: (annotations) => changes.push(annotations),
    onNeedsRelocation: () => undefined,
    onUnsupported: () => undefined,
    onError: (error) => errors.push(error),
  });
  return { annotated, reader, rows, changes, errors };
}

describe("connectAnnotatedReader", () => {
  it("shows a stored annotation in the reader under the id the reader knows it by", () => {
    const { annotated, reader } = connect();
    expect(annotated.show("core-1")).toBe(true);
    expect(reader.shown).toEqual(["core-1"]);
  });

  it("shows an annotation drawn in this session by its reader id once it is saved", async () => {
    const { annotated, reader, changes } = connect();
    reader.opened.request?.onAnnotationsSaved([drawn("reader-new")]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const saved = changes.at(-1)?.find((annotation) => annotation.id !== "core-1");
    expect(saved).toBeDefined();
    expect(annotated.show(saved?.id ?? "")).toBe(true);
    expect(reader.shown).toEqual(["reader-new"]);
  });

  it("jumps to a stored annotation by its reader id, or to its page when the reader does not know it", () => {
    const { annotated, reader } = connect();
    annotated.jumpTo("core-1", 0);
    annotated.jumpTo("core-404", 4);
    expect(reader.navigated).toEqual([{ annotationID: "core-1" }, { pageIndex: 4 }]);
  });

  it("jumps to a page when no annotation is named", () => {
    const { annotated, reader } = connect();
    annotated.jumpTo(undefined, 3);
    expect(reader.navigated).toEqual([{ pageIndex: 3 }]);
  });

  it("opens the reader at the annotation it was asked to start at", () => {
    expect(connect({ storedId: "core-1", page: 0 }).reader.opened.request?.location).toEqual({ annotationID: "core-1" });
    expect(connect({ storedId: "core-404", page: 2 }).reader.opened.request?.location).toEqual({ pageIndex: 2 });
    expect(connect({ page: 5 }).reader.opened.request?.location).toEqual({ pageIndex: 5 });
    expect(connect().reader.opened.request?.location).toBeUndefined();
  });

  it("hands the remembered view to the reader and passes view changes back", () => {
    const reader = fakeReader(layouts);
    const views: unknown[] = [];
    connectAnnotatedReader(reader.open, {
      pdf: new Uint8Array(),
      authorName: "Ezard",
      authorNameOf: () => "Ezard",
      stored: [],
      store: fakeStore().store,
      viewState: { pageIndex: 4, scale: 150 },
      onViewStateChange: (view) => views.push(view),
      onChange: () => undefined,
      onNeedsRelocation: () => undefined,
      onUnsupported: () => undefined,
      onError: () => undefined,
    });
    expect(reader.opened.request?.viewState).toEqual({ pageIndex: 4, scale: 150 });
    expect(reader.opened.request?.sidebar).toBeUndefined();
    reader.opened.request?.onViewStateChange?.({ pageIndex: 5, scale: 150 });
    expect(views).toEqual([{ pageIndex: 5, scale: 150 }]);
    expect(connect().reader.opened.request?.viewState).toBeUndefined();
  });

  it("hands words chosen for 問 Claude from the reader to the page", () => {
    const reader = fakeReader(layouts);
    const asked: unknown[] = [];
    connectAnnotatedReader(reader.open, {
      pdf: new Uint8Array(),
      authorName: "Ezard",
      authorNameOf: () => "Ezard",
      stored: [],
      store: fakeStore().store,
      onAskAboutSelection: (selection) => asked.push(selection),
      onChange: () => undefined,
      onNeedsRelocation: () => undefined,
      onUnsupported: () => undefined,
      onError: () => undefined,
    });
    reader.opened.request?.onAskAboutSelection?.({ text: "People and agents read", page: 1 });
    expect(asked).toEqual([{ text: "People and agents read", page: 1 }]);
    expect(connect().reader.opened.request?.onAskAboutSelection).toBeUndefined();
  });

  it("opens the reader's sidebar as it was left and reports changes to it", () => {
    const reader = fakeReader(layouts);
    const changes: unknown[] = [];
    connectAnnotatedReader(reader.open, {
      pdf: new Uint8Array(),
      authorName: "Ezard",
      authorNameOf: () => "Ezard",
      stored: [],
      store: fakeStore().store,
      sidebar: { sidebarOpen: true, sidebarWidth: 300, sidebarView: "outline" },
      onSidebarChange: (change) => changes.push(change),
      onChange: () => undefined,
      onNeedsRelocation: () => undefined,
      onUnsupported: () => undefined,
      onError: () => undefined,
    });
    expect(reader.opened.request?.sidebar).toEqual({ sidebarOpen: true, sidebarWidth: 300, sidebarView: "outline" });
    reader.opened.request?.onSidebarChange?.({ sidebarOpen: false });
    expect(changes).toEqual([{ sidebarOpen: false }]);
  });

  it("hands the reader the app's shortcuts so they work while the PDF has focus", () => {
    const reader = fakeReader(layouts);
    const pressed: string[] = [];
    connectAnnotatedReader(reader.open, {
      pdf: new Uint8Array(),
      authorName: "Ezard",
      authorNameOf: () => "Ezard",
      stored: [],
      store: fakeStore().store,
      shortcuts: { platform: "darwin", onShortcut: (shortcut) => pressed.push(shortcut) },
      onChange: () => undefined,
      onNeedsRelocation: () => undefined,
      onUnsupported: () => undefined,
      onError: () => undefined,
    });
    expect(reader.opened.request?.shortcuts?.platform).toBe("darwin");
    reader.opened.request?.shortcuts?.onShortcut("reading-mode");
    expect(pressed).toEqual(["reading-mode"]);
  });

  it("passes the reader's spread and scroll changes on to the screen", () => {
    const reader = fakeReader(layouts);
    const modes: unknown[] = [];
    connectAnnotatedReader(reader.open, {
      pdf: new Uint8Array(),
      authorName: "Ezard",
      authorNameOf: () => "Ezard",
      stored: [],
      store: fakeStore().store,
      onViewModeChange: (mode) => modes.push(mode),
      onChange: () => undefined,
      onNeedsRelocation: () => undefined,
      onUnsupported: () => undefined,
      onError: () => undefined,
    });
    reader.opened.request?.onViewModeChange?.({ spread: 1, scroll: 0 });
    expect(modes).toEqual([{ spread: 1, scroll: 0 }]);
  });

  it("shows a claim's mark without ever saving it as an annotation", async () => {
    const { annotated, reader, rows, errors } = connect();
    const claim = { id: "c1", page: 1, quote: { exact: "agents read papers", prefix: "", suffix: "" }, color: "#4f7a40", comment: "A claim", authorName: "AI", createdAt: "2026-12-19T00:00:00.000Z" };
    expect(annotated.showClaim("c1")).toBe(false);
    expect(await annotated.showClaims([claim])).toEqual(new Set());
    expect(annotated.showClaim("c1")).toBe(true);
    const [readerId] = reader.shown;
    reader.opened.request?.onAnnotationsSaved([drawn(readerId ?? "")]);
    await annotated.session.settled();
    expect([...rows.keys()]).toEqual(["core-1"]);
    expect(errors).toEqual([]);
  });

  it("does nothing for an id it does not know", () => {
    const { annotated, reader } = connect();
    expect(annotated.show("core-404")).toBe(false);
    expect(reader.shown).toEqual([]);
  });

  it("saves a comment and redraws the annotation with it", async () => {
    const { annotated, reader, rows, errors } = connect();
    const updated = await annotated.edit("core-1", { comment: "Key claim for chapter 2" });
    expect(updated?.comment).toBe("Key claim for chapter 2");
    expect(rows.get("core-1")?.comment).toBe("Key claim for chapter 2");
    expect(reader.set.at(-1)).toEqual([expect.objectContaining({ id: "core-1", comment: "Key claim for chapter 2" })]);
    expect(errors).toEqual([]);
  });

  it("moves a highlight that lost its place to the page where its words are, under the same reader id", async () => {
    const { annotated, reader, rows, errors } = connect();
    const moved = await annotated.relocate("core-1");
    expect(moved?.page).toBe(1);
    expect(moved?.rects).toEqual([[50 + 16 * 5, 687.516, 50 + 38 * 5, 698.616]]);
    expect(moved?.quote?.exact).toBe("People and agents read");
    expect(rows.has("core-1")).toBe(false);
    expect(rows.get(moved?.id ?? "")?.page).toBe(1);
    expect(reader.set.at(-1)).toEqual([expect.objectContaining({ id: "core-1", position: { pageIndex: 1, rects: moved?.rects } })]);
    expect(annotated.show(moved?.id ?? "")).toBe(true);
    expect(reader.shown).toEqual(["core-1"]);
    expect(errors).toEqual([]);
  });

  it("leaves a highlight alone when its words are on no page", async () => {
    const { annotated, reader, rows } = connect(undefined, [layouts[0] ?? { items: [] }]);
    expect(await annotated.relocate("core-1")).toBeUndefined();
    expect(await annotated.relocate("core-404")).toBeUndefined();
    expect(reader.set).toEqual([]);
    expect(rows.get("core-1")).toEqual(storedRow);
  });
});
