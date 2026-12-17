export type ReaderShortcut = "reading-mode";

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
  return undefined;
}

export function readingModeShortcutLabel(platform: string): string {
  return isMac(platform) ? "⌘⇧F" : "Ctrl+Shift+F";
}
