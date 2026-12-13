import type * as Y from "yjs";

export function replaceText(text: Y.Text, next: string): void {
  const current = text.toJSON();
  if (current === next) {
    return;
  }
  let start = 0;
  const shortest = Math.min(current.length, next.length);
  while (start < shortest && current[start] === next[start]) {
    start += 1;
  }
  let endCurrent = current.length;
  let endNext = next.length;
  while (endCurrent > start && endNext > start && current[endCurrent - 1] === next[endNext - 1]) {
    endCurrent -= 1;
    endNext -= 1;
  }
  const apply = (): void => {
    if (endCurrent > start) {
      text.delete(start, endCurrent - start);
    }
    if (endNext > start) {
      text.insert(start, next.slice(start, endNext));
    }
  };
  if (text.doc === null) {
    apply();
  } else {
    text.doc.transact(apply);
  }
}
