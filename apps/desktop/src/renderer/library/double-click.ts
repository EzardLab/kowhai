export interface ListPress {
  readonly button: number;
  readonly detail: number;
}

export type RepeatClick = { readonly kind: "own" } | { readonly kind: "swallow" } | { readonly kind: "open"; readonly paperId: string };

export function firstPressedPaper(before: string | null, press: ListPress, paperId: string | null): string | null {
  if (press.button !== 0) {
    return null;
  }
  return press.detail <= 1 ? paperId : before;
}

export function repeatClick(pressed: string | null, click: ListPress): RepeatClick {
  if (pressed === null || click.button !== 0 || click.detail < 2) {
    return { kind: "own" };
  }
  return click.detail === 2 ? { kind: "open", paperId: pressed } : { kind: "swallow" };
}
