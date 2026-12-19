export type ReviewKey = "next" | "previous" | "confirm" | "edit" | "reject";

export interface KeyPress {
  readonly key: string;
  readonly repeat: boolean;
  readonly isComposing: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

export function reviewKey(press: KeyPress): ReviewKey | null {
  if (press.isComposing || press.ctrlKey || press.metaKey || press.altKey) {
    return null;
  }
  if (press.key === "ArrowDown") {
    return "next";
  }
  if (press.key === "ArrowUp") {
    return "previous";
  }
  if (press.repeat) {
    return null;
  }
  switch (press.key.toLowerCase()) {
    case "enter":
      return "confirm";
    case "e":
      return "edit";
    case "r":
      return "reject";
    default:
      return null;
  }
}
