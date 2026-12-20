export type TabShortcut = "next-tab" | "previous-tab" | "close-tab";
export type HistoryShortcut = "undo" | "redo";
export type ReaderShortcut = "reading-mode" | "search" | TabShortcut | HistoryShortcut;

export interface ShortcutKey {
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

const isMac = (platform: string): boolean => platform === "darwin";

export function readerShortcut(key: ShortcutKey, platform: string): ReaderShortcut | undefined {
  const command = isMac(platform) ? key.metaKey && !key.ctrlKey : key.ctrlKey && !key.metaKey;
  if (command && key.shiftKey && !key.altKey && key.code === "KeyF") {
    return "reading-mode";
  }
  if (command && !key.shiftKey && !key.altKey && key.code === "KeyW") {
    return "close-tab";
  }
  if (command && !key.shiftKey && !key.altKey && key.code === "KeyK") {
    return "search";
  }
  if (command && !key.altKey && key.code === "KeyZ") {
    return key.shiftKey ? "redo" : "undo";
  }
  if (!isMac(platform) && key.ctrlKey && !key.metaKey && !key.shiftKey && !key.altKey && key.code === "KeyY") {
    return "redo";
  }
  if (key.ctrlKey && !key.metaKey && !key.altKey && key.code === "Tab") {
    return key.shiftKey ? "previous-tab" : "next-tab";
  }
  return undefined;
}

export function isTabShortcut(shortcut: ReaderShortcut): shortcut is TabShortcut {
  return shortcut === "next-tab" || shortcut === "previous-tab" || shortcut === "close-tab";
}

export function isHistoryShortcut(shortcut: ReaderShortcut): shortcut is HistoryShortcut {
  return shortcut === "undo" || shortcut === "redo";
}

const typingTags = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function isTypingTarget(target: unknown): boolean {
  if (typeof target !== "object" || target === null) {
    return false;
  }
  const tag: unknown = Reflect.get(target, "tagName");
  return Reflect.get(target, "isContentEditable") === true || (typeof tag === "string" && typingTags.has(tag.toUpperCase()));
}

export function undoShortcutLabels(platform: string): readonly string[] {
  return isMac(platform) ? ["⌘Z"] : ["Ctrl+Z"];
}

export function redoShortcutLabels(platform: string): readonly string[] {
  return isMac(platform) ? ["⌘⇧Z"] : ["Ctrl+Shift+Z", "Ctrl+Y"];
}

export function closeTabShortcutLabel(platform: string): string {
  return isMac(platform) ? "⌘W" : "Ctrl+W";
}

export function readingModeShortcutLabel(platform: string): string {
  return isMac(platform) ? "⌘⇧F" : "Ctrl+Shift+F";
}

export function searchShortcutLabel(platform: string): string {
  return isMac(platform) ? "⌘K" : "Ctrl+K";
}
