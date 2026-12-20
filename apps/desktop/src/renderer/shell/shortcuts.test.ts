import { closeTabShortcutLabel, readerShortcut, readingModeShortcutLabel, searchShortcutLabel } from "@kowhai/reader-bridge";
import { describe, expect, it } from "vitest";
import { libraryKey } from "../library/library-keys";
import { reviewKey } from "../review/review-keys";
import { opensShortcutSheet, type SheetKeyPress } from "./shortcut-sheet-key";
import { keyPlatform, libraryShortcutRows, readerShortcutRows, reviewShortcutRows, shortcutSections, shortcutSheetRow, shortcutSources } from "./shortcuts";

const rendererFiles = import.meta.glob<string>("../**/*.{ts,tsx}", { eager: true, query: "?raw", import: "default" });
const readerBridgeFiles = import.meta.glob<string>("../../../../../packages/reader-bridge/src/**/*.ts", { eager: true, query: "?raw", import: "default" });

const repoPath = (globPath: string): string =>
  globPath.startsWith("../../../../../") ? globPath.slice("../../../../../".length) : `apps/desktop/src/renderer/${globPath.slice("../".length)}`;

const handlesKeys = /onKeyDown|["']keydown["']|attachCustomKeyEventHandler/;

const sourceFiles: ReadonlyMap<string, string> = new Map(
  Object.entries({ ...rendererFiles, ...readerBridgeFiles })
    .filter(([path]) => !/\.test\.tsx?$/.test(path) && !path.endsWith(".d.ts"))
    .map(([path, text]) => [repoPath(path), text]),
);

const allRows = shortcutSections.flatMap((section) => section.rows);

describe("the shortcut sheet", () => {
  it("names every file that listens for keys, so a new shortcut cannot be left off", () => {
    const listening = [...sourceFiles].filter(([, text]) => handlesKeys.test(text)).map(([path]) => path);
    const listed = shortcutSources();
    expect(listening.length).toBeGreaterThan(5);
    expect(listening.filter((path) => !listed.has(path))).toEqual([]);
  });

  it("only names files that exist and listen for keys", () => {
    const stale = [...shortcutSources()].filter((path) => !handlesKeys.test(sourceFiles.get(path) ?? ""));
    expect(stale).toEqual([]);
  });

  it("lists every reader shortcut with the keys the reader bridge actually reacts to", () => {
    const entries = Object.entries(readerShortcutRows);
    expect(entries.map(([id]) => id).sort()).toEqual(["close-tab", "next-tab", "previous-tab", "reading-mode", "redo", "search", "undo"]);
    for (const [id, row] of entries) {
      expect(allRows).toContain(row);
      expect(readerShortcut(row.presses.mac, "darwin")).toBe(id);
      expect(readerShortcut(row.presses.other, "win32")).toBe(id);
      expect(readerShortcut(row.presses.other, "linux")).toBe(id);
    }
  });

  it("shows the same labels as the reader's own buttons, with the macOS variants", () => {
    expect(readerShortcutRows["close-tab"].keys).toEqual({ mac: [closeTabShortcutLabel("darwin")], other: [closeTabShortcutLabel("linux")] });
    expect(readerShortcutRows["reading-mode"].keys).toEqual({ mac: ["⌘⇧F"], other: [readingModeShortcutLabel("win32")] });
    expect(readerShortcutRows["next-tab"].keys.other).toEqual(["Ctrl+Tab"]);
    expect(readerShortcutRows.search.keys).toEqual({ mac: ["⌘K"], other: [searchShortcutLabel("linux")] });
    expect(readerShortcutRows.undo.keys).toEqual({ mac: ["⌘Z"], other: ["Ctrl+Z"] });
    expect(readerShortcutRows.redo.keys).toEqual({ mac: ["⌘⇧Z"], other: ["Ctrl+Shift+Z", "Ctrl+Y"] });
  });

  it("lists every review key with a press the review screen reacts to", () => {
    const entries = Object.entries(reviewShortcutRows);
    expect(entries.map(([id]) => id).sort()).toEqual(["confirm", "edit", "next", "previous", "reject"]);
    for (const [id, row] of entries) {
      expect(allRows).toContain(row);
      expect(reviewKey(row.press)).toBe(id);
    }
  });

  it("lists every library key with presses the library reacts to", () => {
    const entries = Object.entries(libraryShortcutRows);
    expect(entries.map(([id]) => id).sort()).toEqual(["details", "escape", "next", "open", "previous", "search"]);
    for (const [id, row] of entries) {
      expect(allRows).toContain(row);
      expect(row.presses.length).toBeGreaterThan(0);
      for (const press of row.presses) {
        expect(libraryKey(press)).toBe(id);
      }
    }
  });

  it("gives every row keys on both platforms and a unique id", () => {
    for (const row of allRows) {
      expect(row.keys.mac.length).toBeGreaterThan(0);
      expect(row.keys.other.length).toBeGreaterThan(0);
      expect(row.sources.length).toBeGreaterThan(0);
    }
    expect(new Set(allRows.map((row) => row.id)).size).toBe(allRows.length);
    expect(allRows).toContain(shortcutSheetRow);
  });

  it("picks the macOS keys only on macOS", () => {
    expect(keyPlatform("darwin")).toBe("mac");
    expect(keyPlatform("win32")).toBe("other");
    expect(keyPlatform("linux")).toBe("other");
  });
});

describe("opening the sheet with ?", () => {
  const question: SheetKeyPress = { key: "?", ctrlKey: false, metaKey: false, altKey: false, isComposing: false, defaultPrevented: false };

  it("opens on ? outside a field", () => {
    expect(opensShortcutSheet(question, false)).toBe(true);
  });

  it("does not open while typing in a field", () => {
    expect(opensShortcutSheet(question, true)).toBe(false);
  });

  it("does not open with a modifier, while composing, or when something else took the key", () => {
    expect(opensShortcutSheet({ ...question, ctrlKey: true }, false)).toBe(false);
    expect(opensShortcutSheet({ ...question, metaKey: true }, false)).toBe(false);
    expect(opensShortcutSheet({ ...question, altKey: true }, false)).toBe(false);
    expect(opensShortcutSheet({ ...question, isComposing: true }, false)).toBe(false);
    expect(opensShortcutSheet({ ...question, defaultPrevented: true }, false)).toBe(false);
    expect(opensShortcutSheet({ ...question, key: "/" }, false)).toBe(false);
  });
});
