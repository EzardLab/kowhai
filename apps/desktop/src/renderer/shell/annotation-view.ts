import type { ReaderAnnotation } from "@kowhai/reader-bridge";
import type { AnnotationColor } from "../design/tokens";

const zoteroColors: ReadonlyMap<string, AnnotationColor> = new Map([
  ["#ffd400", "anno-gold"],
  ["#f19837", "anno-gold"],
  ["#ff6666", "anno-red"],
  ["#e56eee", "anno-red"],
  ["#5fb236", "anno-green"],
  ["#2ea8e5", "anno-blue"],
  ["#a28ae5", "anno-purple"],
  ["#aaaaaa", "anno-gray"],
]);

export function annotationColorFor(color: string): AnnotationColor {
  return zoteroColors.get(color.toLowerCase()) ?? "anno-gold";
}

const kinds: Readonly<Record<ReaderAnnotation["type"], { readonly kind: string; readonly empty: string }>> = {
  highlight: { kind: "螢光標記", empty: "（螢光標記，沒有文字）" },
  underline: { kind: "底線", empty: "（底線，沒有文字）" },
  note: { kind: "便利貼", empty: "（便利貼，沒有文字）" },
  text: { kind: "文字框", empty: "（文字框，沒有文字）" },
  image: { kind: "圖片區域", empty: "（圖片區域，沒有文字）" },
  ink: { kind: "手繪", empty: "（手繪，沒有文字）" },
};

export interface AnnotationView {
  readonly kind: string;
  readonly page: string;
  readonly quote: string;
}

export function describeAnnotation(annotation: Pick<ReaderAnnotation, "type" | "pageLabel" | "text">): AnnotationView {
  const { kind, empty } = kinds[annotation.type];
  const text = annotation.text ?? "";
  return { kind, page: `第 ${annotation.pageLabel} 頁`, quote: text.length > 0 ? text : empty };
}
