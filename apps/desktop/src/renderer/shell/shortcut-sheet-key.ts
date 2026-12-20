export interface SheetKeyPress {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly isComposing: boolean;
  readonly defaultPrevented: boolean;
}

export const typingFields = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

export function opensShortcutSheet(press: SheetKeyPress, typing: boolean): boolean {
  return press.key === "?" && !typing && !press.ctrlKey && !press.metaKey && !press.altKey && !press.isComposing && !press.defaultPrevented;
}
