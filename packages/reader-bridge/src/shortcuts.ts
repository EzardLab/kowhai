export type TabShortcut = "next-tab" | "previous-tab" | "close-tab";
export type ReaderShortcut = "reading-mode" | "search" | TabShortcut;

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
  if (key.ctrlKey && !key.metaKey && !key.altKey && key.code === "Tab") {
    return key.shiftKey ? "previous-tab" : "next-tab";
  }
  return undefined;
}

export function isTabShortcut(shortcut: ReaderShortcut): shortcut is TabShortcut {
  return shortcut === "next-tab" || shortcut === "previous-tab" || shortcut === "close-tab";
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
