export type ReaderAnnotationKind = "highlight" | "underline" | "note" | "text" | "image" | "ink";

export type ReaderRect = readonly [number, number, number, number];

export interface ReaderQuote {
  readonly exact: string;
  readonly prefix: string;
  readonly suffix: string;
}

export interface ReaderInk {
  readonly width: number;
  readonly paths: readonly (readonly number[])[];
}

export interface ReaderAnnotationDraft {
  readonly kind: ReaderAnnotationKind;
  readonly page: number;
  readonly rects: readonly ReaderRect[];
  readonly quote?: ReaderQuote;
  readonly fontSize?: number;
  readonly rotation?: number;
  readonly ink?: ReaderInk;
  readonly color: string;
  readonly comment: string;
}

export interface ReaderAnnotationRecord extends ReaderAnnotationDraft {
  readonly id: string;
  readonly authorId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ReaderAnnotationChange {
  readonly kind?: ReaderAnnotationKind;
  readonly color?: string;
  readonly comment?: string;
}

export interface ReaderPaperRequest {
  readonly sha256: string;
  readonly fileName: string;
  readonly content: Uint8Array;
}

export interface ReaderMember {
  readonly id: string;
  readonly name: string;
}

export interface ReaderPaper {
  readonly paperId: string;
  readonly title: string;
  readonly viewerId: string;
  readonly members: readonly ReaderMember[];
  readonly annotations: readonly ReaderAnnotationRecord[];
}

export type StoredPaperResult =
  | { readonly kind: "opened"; readonly fileName: string; readonly content: Uint8Array; readonly paper: ReaderPaper }
  | { readonly kind: "no-pdf"; readonly title: string }
  | { readonly kind: "not-here"; readonly title: string }
  | { readonly kind: "unknown" };

export interface ReaderAddRequest {
  readonly paperId: string;
  readonly draft: ReaderAnnotationDraft;
}

export interface ReaderUpdateRequest {
  readonly id: string;
  readonly change: ReaderAnnotationChange;
}

export interface ReaderBridge {
  readonly openPaper: (request: ReaderPaperRequest) => Promise<ReaderPaper>;
  readonly openStoredPaper: (paperId: string) => Promise<StoredPaperResult>;
  readonly addAnnotation: (request: ReaderAddRequest) => Promise<ReaderAnnotationRecord>;
  readonly updateAnnotation: (request: ReaderUpdateRequest) => Promise<ReaderAnnotationRecord>;
  readonly removeAnnotation: (id: string) => Promise<void>;
}

export const readerChannels = {
  openPaper: "reader:open-paper",
  openStoredPaper: "reader:open-stored-paper",
  addAnnotation: "reader:add-annotation",
  updateAnnotation: "reader:update-annotation",
  removeAnnotation: "reader:remove-annotation",
} as const;

const kinds: readonly unknown[] = ["highlight", "underline", "note", "text", "image", "ink"];
const sha256Pattern = /^[0-9a-f]{64}$/u;

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function stringAt(value: object, key: string): string | undefined {
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : undefined;
}

function nonEmptyAt(value: object, key: string): string | undefined {
  const field = stringAt(value, key);
  return field === undefined || field === "" ? undefined : field;
}

function isKind(value: unknown): value is ReaderAnnotationKind {
  return kinds.includes(value);
}

function isRect(value: unknown): value is ReaderRect {
  return Array.isArray(value) && value.length === 4 && value.every((each) => typeof each === "number" && Number.isFinite(each));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPath(value: unknown): value is readonly number[] {
  return Array.isArray(value) && value.length >= 2 && value.length % 2 === 0 && value.every(isFiniteNumber);
}

export function parseInk(value: unknown): ReaderInk | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const width: unknown = Reflect.get(value, "width");
  const paths: unknown = Reflect.get(value, "paths");
  if (!isFiniteNumber(width) || width <= 0 || !Array.isArray(paths) || paths.length === 0 || !paths.every(isPath)) {
    return undefined;
  }
  return { width, paths: paths.map((path) => [...path]) };
}

function shapeOf(value: object): Pick<ReaderAnnotationDraft, "fontSize" | "rotation" | "ink"> | undefined {
  const fontSize: unknown = Reflect.get(value, "fontSize");
  const rotation: unknown = Reflect.get(value, "rotation");
  const rawInk: unknown = Reflect.get(value, "ink");
  if ((fontSize !== undefined && (!isFiniteNumber(fontSize) || fontSize <= 0)) || (rotation !== undefined && !isFiniteNumber(rotation))) {
    return undefined;
  }
  const ink = rawInk === undefined ? undefined : parseInk(rawInk);
  if (rawInk !== undefined && ink === undefined) {
    return undefined;
  }
  return {
    ...(fontSize === undefined ? {} : { fontSize }),
    ...(rotation === undefined ? {} : { rotation }),
    ...(ink === undefined ? {} : { ink }),
  };
}

export function parseQuote(value: unknown): ReaderQuote | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const exact = nonEmptyAt(value, "exact");
  const prefix = stringAt(value, "prefix");
  const suffix = stringAt(value, "suffix");
  if (exact === undefined || prefix === undefined || suffix === undefined) {
    return undefined;
  }
  return { exact, prefix, suffix };
}

export function parseDraft(value: unknown): ReaderAnnotationDraft | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const kind: unknown = Reflect.get(value, "kind");
  const page: unknown = Reflect.get(value, "page");
  const rects: unknown = Reflect.get(value, "rects");
  const rawQuote: unknown = Reflect.get(value, "quote");
  const color = nonEmptyAt(value, "color");
  const comment = stringAt(value, "comment");
  if (!isKind(kind) || typeof page !== "number" || !Number.isInteger(page) || page < 0) {
    return undefined;
  }
  if (!Array.isArray(rects) || !rects.every(isRect) || color === undefined || comment === undefined) {
    return undefined;
  }
  const shape = shapeOf(value);
  if (shape === undefined) {
    return undefined;
  }
  const base = { kind, page, rects: rects.map((rect): ReaderRect => [rect[0], rect[1], rect[2], rect[3]]), ...shape, color, comment };
  if (rawQuote === undefined) {
    return base;
  }
  const quote = parseQuote(rawQuote);
  return quote === undefined ? undefined : { ...base, quote };
}

export function parseRecord(value: unknown): ReaderAnnotationRecord | undefined {
  const draft = parseDraft(value);
  if (draft === undefined || !isObject(value)) {
    return undefined;
  }
  const id = nonEmptyAt(value, "id");
  const authorId = nonEmptyAt(value, "authorId");
  const createdAt = nonEmptyAt(value, "createdAt");
  const updatedAt = nonEmptyAt(value, "updatedAt");
  if (id === undefined || authorId === undefined || createdAt === undefined || updatedAt === undefined) {
    return undefined;
  }
  return { ...draft, id, authorId, createdAt, updatedAt };
}

export function parseChange(value: unknown): ReaderAnnotationChange | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const kind: unknown = Reflect.get(value, "kind");
  const color: unknown = Reflect.get(value, "color");
  const comment: unknown = Reflect.get(value, "comment");
  if ((kind !== undefined && !isKind(kind)) || (color !== undefined && typeof color !== "string") || (comment !== undefined && typeof comment !== "string")) {
    return undefined;
  }
  return {
    ...(kind === undefined ? {} : { kind }),
    ...(color === undefined ? {} : { color }),
    ...(comment === undefined ? {} : { comment }),
  };
}

export function parsePaperRequest(value: unknown): ReaderPaperRequest | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const sha256 = stringAt(value, "sha256");
  const fileName = nonEmptyAt(value, "fileName");
  const content: unknown = Reflect.get(value, "content");
  if (sha256 === undefined || !sha256Pattern.test(sha256) || fileName === undefined || !(content instanceof Uint8Array) || content.byteLength === 0) {
    return undefined;
  }
  return { sha256, fileName, content };
}

export function parseAddRequest(value: unknown): ReaderAddRequest | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const paperId = nonEmptyAt(value, "paperId");
  const draft = parseDraft(Reflect.get(value, "draft"));
  return paperId === undefined || draft === undefined ? undefined : { paperId, draft };
}

export function parseUpdateRequest(value: unknown): ReaderUpdateRequest | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const id = nonEmptyAt(value, "id");
  const change = parseChange(Reflect.get(value, "change"));
  return id === undefined || change === undefined ? undefined : { id, change };
}

export function parseAnnotationId(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function parseMember(value: unknown): ReaderMember | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const id = nonEmptyAt(value, "id");
  const name = nonEmptyAt(value, "name");
  return id === undefined || name === undefined ? undefined : { id, name };
}

function parseAll<T>(value: unknown, parse: (each: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const parsed: T[] = [];
  for (const each of value) {
    const item = parse(each);
    if (item === undefined) {
      return undefined;
    }
    parsed.push(item);
  }
  return parsed;
}

export function parsePaper(value: unknown): ReaderPaper | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const paperId = nonEmptyAt(value, "paperId");
  const title = nonEmptyAt(value, "title");
  const viewerId = nonEmptyAt(value, "viewerId");
  const members = parseAll(Reflect.get(value, "members"), parseMember);
  const annotations = parseAll(Reflect.get(value, "annotations"), parseRecord);
  if (paperId === undefined || title === undefined || viewerId === undefined || members === undefined || annotations === undefined) {
    return undefined;
  }
  return { paperId, title, viewerId, members, annotations };
}

export function parsePaperId(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function parseStoredPaperResult(value: unknown): StoredPaperResult | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const kind: unknown = Reflect.get(value, "kind");
  if (kind === "unknown") {
    return { kind };
  }
  if (kind === "no-pdf" || kind === "not-here") {
    const title = nonEmptyAt(value, "title");
    return title === undefined ? undefined : { kind, title };
  }
  if (kind !== "opened") {
    return undefined;
  }
  const fileName = nonEmptyAt(value, "fileName");
  const content: unknown = Reflect.get(value, "content");
  const paper = parsePaper(Reflect.get(value, "paper"));
  if (fileName === undefined || !(content instanceof Uint8Array) || content.byteLength === 0 || paper === undefined) {
    return undefined;
  }
  return { kind, fileName, content, paper };
}
