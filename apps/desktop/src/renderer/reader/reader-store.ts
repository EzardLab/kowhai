import type { AnnotationStore, StoredAnnotation } from "@kowhai/reader-bridge";
import type { ReaderAnnotationRecord, ReaderBridge } from "../../shared/reader";

export function toStored(record: ReaderAnnotationRecord): StoredAnnotation {
  return {
    id: record.id,
    kind: record.kind,
    page: record.page,
    rects: record.rects.map((rect): [number, number, number, number] => [rect[0], rect[1], rect[2], rect[3]]),
    ...(record.quote === undefined ? {} : { quote: record.quote }),
    ...(record.fontSize === undefined ? {} : { fontSize: record.fontSize }),
    ...(record.rotation === undefined ? {} : { rotation: record.rotation }),
    ...(record.ink === undefined ? {} : { ink: { width: record.ink.width, paths: record.ink.paths.map((path) => [...path]) } }),
    color: record.color,
    comment: record.comment,
    authorId: record.authorId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function storeFor(reader: ReaderBridge, paperId: string): AnnotationStore {
  return {
    add: async (draft) => toStored(await reader.addAnnotation({ paperId, draft })),
    update: async (id, change) => toStored(await reader.updateAnnotation({ id, change })),
    remove: (id) => reader.removeAnnotation(id),
  };
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", copy));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export interface AnnotationSwatch {
  readonly color: string;
  readonly label: string;
}

export const annotationSwatches: readonly AnnotationSwatch[] = [
  { color: "#ffd400", label: "黃色" },
  { color: "#ff6666", label: "紅色" },
  { color: "#5fb236", label: "綠色" },
  { color: "#2ea8e5", label: "藍色" },
  { color: "#a28ae5", label: "紫色" },
];

export function inReadingOrder(annotations: readonly StoredAnnotation[]): StoredAnnotation[] {
  const top = (annotation: StoredAnnotation): number => Math.max(...annotation.rects.map((rect) => rect[3]), Number.NEGATIVE_INFINITY);
  return [...annotations].sort((a, b) => a.page - b.page || top(b) - top(a) || a.createdAt.localeCompare(b.createdAt));
}
