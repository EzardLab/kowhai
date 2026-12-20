import type { VersionsBridge } from "./versions";
import type { ReviewBridge } from "./review";
import type { ClassifyBridge } from "./classify";
import type { CollectionAction, CollectionOutcome } from "./collections-api";
import type { PaperDetailsBridge } from "./paper-details-api";
import type { ImportBridge } from "./import-api";
import type { ReaderBridge } from "./reader";
import type { ClaimsBridge } from "./claims";
import type { FindPapersBridge } from "./find-papers";
import type { TasksBridge } from "./tasks";
import type { ComparisonsBridge } from "./comparisons";
import type { SummariesBridge } from "./summaries";
import type { AgentTerminalBridge } from "./agent-terminal";
import { isReadingStatus, type ReadingStatus, type ReadingStatusAction, type ReadingStatusOutcome } from "./reading-status-api";
import type { SearchBridge } from "./search";
import type { CitationsBridge } from "./citations";
import type { UndoBridge } from "./undo";

export type AgentSelfTestResult =
  | { readonly ok: true; readonly reply: string; readonly claudePath: string }
  | { readonly ok: false; readonly reason: string; readonly message: string };

export interface AgentBridge {
  readonly selfTest: () => Promise<AgentSelfTestResult>;
}

export type SyncMode = "off" | "folder" | "drive" | "cloud";

export type SyncState = "never" | "syncing" | "ok" | "failed";

export type SyncProblemKind = "offline" | "sign-in" | "drive-full" | "cloud-token" | "cloud-full" | "rate-limited" | "server" | "other";

export interface PaperSyncSummary {
  readonly uploaded: number;
  readonly downloaded: number;
  readonly notUploadedYet: number;
  readonly damaged: number;
  readonly failed: number;
  readonly problem: SyncProblemKind | null;
}

export interface SyncProgress {
  readonly done: number;
  readonly total: number;
}

export interface SyncStatus {
  readonly mode: SyncMode;
  readonly state: SyncState;
  readonly message: string;
  readonly deviceId: string;
  readonly problem: SyncProblemKind | null;
  readonly papers: PaperSyncSummary | null;
  readonly uploading: SyncProgress | null;
  readonly foldersWaiting: number;
}

export interface SyncOverview {
  readonly status: SyncStatus;
  readonly autoSync: boolean;
  readonly lastSyncedAt: number | null;
  readonly nextSyncAt: number | null;
  readonly failuresInARow: number;
}

export interface SyncBridge {
  readonly overview: () => Promise<SyncOverview>;
  readonly setAutoSync: (on: boolean) => Promise<SyncOverview>;
  readonly onChanged: (listener: (overview: SyncOverview) => void) => () => void;
}

export interface LibraryChange {
  readonly origin: "local" | "sync";
  readonly parts: readonly string[];
}

export interface PaperCsl {
  readonly type: string;
  readonly title: string;
  readonly [field: string]: unknown;
}

export interface LibraryPaperRecord {
  readonly id: string;
  readonly csl: PaperCsl;
  readonly hasPdf: boolean;
  readonly doi?: string | undefined;
  readonly arxivId?: string | undefined;
  readonly reading?: ReadingStatus | undefined;
}

export type ClaimState = "pending" | "verified" | "rejected";

export interface LibraryCollectionRecord {
  readonly id: string;
  readonly name: string;
  readonly parentId?: string | undefined;
  readonly paperIds: readonly string[];
}

export interface LibraryPapersSnapshot {
  readonly papers: readonly LibraryPaperRecord[];
  readonly collections: readonly LibraryCollectionRecord[];
  readonly annotations: readonly { readonly paperId: string }[];
  readonly claims: readonly { readonly paperId: string; readonly state: ClaimState }[];
}

export interface LibraryBridge {
  readonly listPapers: () => Promise<LibraryPapersSnapshot>;
  readonly changeCollection: (action: CollectionAction) => Promise<CollectionOutcome>;
  readonly changeReadingStatus: (action: ReadingStatusAction) => Promise<ReadingStatusOutcome>;
  readonly paperDetails: PaperDetailsBridge["paperDetails"];
  readonly editPaperDetails: PaperDetailsBridge["editPaperDetails"];
  readonly getNote: () => Promise<string>;
  readonly setNote: (note: string) => Promise<void>;
  readonly syncNow: () => Promise<SyncStatus>;
  readonly getSyncStatus: () => Promise<SyncStatus>;
  readonly onNoteChanged: (listener: (note: string) => void) => () => void;
  readonly onChanged: (listener: (change: LibraryChange) => void) => () => void;
}

export interface LibraryDocBridge {
  readonly state: () => Promise<Uint8Array>;
  readonly applyNoteEdit: (update: Uint8Array) => Promise<boolean>;
  readonly onUpdate: (listener: (update: Uint8Array) => void) => () => void;
}

export type GoogleSignInState = "unavailable" | "signed-out" | "signing-in" | "signed-in";

export interface GoogleAccountStatus {
  readonly state: GoogleSignInState;
  readonly message: string;
  readonly email: string;
}

export interface GoogleBridge {
  readonly status: () => Promise<GoogleAccountStatus>;
  readonly signIn: () => Promise<GoogleAccountStatus>;
  readonly signOut: () => Promise<GoogleAccountStatus>;
  readonly openDrive: () => Promise<GoogleAccountStatus>;
}

export interface KowhaiBridge {
  readonly platform: string;
  readonly version: string;
  readonly agent: AgentBridge;
  readonly agentTerminal: AgentTerminalBridge;
  readonly library: LibraryBridge;
  readonly libraryDoc: LibraryDocBridge;
  readonly google: GoogleBridge;
  readonly sync: SyncBridge;
  readonly versions: VersionsBridge;
  readonly review: ReviewBridge;
  readonly classify: ClassifyBridge;
  readonly findPapers: FindPapersBridge;
  readonly claims: ClaimsBridge;
  readonly summaries: SummariesBridge;
  readonly tasks: TasksBridge;
  readonly comparisons: ComparisonsBridge;
  readonly importer: ImportBridge;
  readonly reader: ReaderBridge;
  readonly search: SearchBridge;
  readonly citations: CitationsBridge;
  readonly undo: UndoBridge;
}

export const ipcChannels = {
  agentSelfTest: "agent:self-test",
  libraryGetNote: "library:get-note",
  librarySetNote: "library:set-note",
  libraryNoteChanged: "library:note-changed",
  libraryChanged: "library:changed",
  libraryListPapers: "library:list-papers",
  libraryDocState: "library-doc:state",
  libraryDocApplyNoteEdit: "library-doc:apply-note-edit",
  libraryDocUpdate: "library-doc:update",
  syncNow: "sync:now",
  syncStatus: "sync:status",
  syncOverview: "sync:overview",
  syncSetAuto: "sync:set-auto",
  syncChanged: "sync:changed",
  googleStatus: "google:status",
  googleSignIn: "google:sign-in",
  googleSignOut: "google:sign-out",
  googleOpenDrive: "google:open-drive",
} as const;

function hasString(value: object, key: string): boolean {
  return typeof Reflect.get(value, key) === "string";
}

export function isAgentSelfTestResult(value: unknown): value is AgentSelfTestResult {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const ok: unknown = Reflect.get(value, "ok");
  if (ok === true) {
    return hasString(value, "reply") && hasString(value, "claudePath");
  }
  return ok === false && hasString(value, "reason") && hasString(value, "message");
}

const syncModes: readonly unknown[] = ["off", "folder", "drive", "cloud"];
const syncStates: readonly unknown[] = ["never", "syncing", "ok", "failed"];

const syncProblems: readonly unknown[] = ["offline", "sign-in", "drive-full", "cloud-token", "cloud-full", "rate-limited", "server", "other"];

function isProblemOrNull(value: unknown): value is SyncProblemKind | null {
  return value === null || syncProblems.includes(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPaperSyncSummary(value: unknown): value is PaperSyncSummary {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  return (
    ["uploaded", "downloaded", "notUploadedYet", "damaged", "failed"].every((key) => isCount(Reflect.get(value, key))) &&
    isProblemOrNull(Reflect.get(value, "problem"))
  );
}

function isSyncProgress(value: unknown): value is SyncProgress {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const done: unknown = Reflect.get(value, "done");
  const total: unknown = Reflect.get(value, "total");
  return isCount(done) && isCount(total) && done <= total;
}

export function isSyncStatus(value: unknown): value is SyncStatus {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const papers: unknown = Reflect.get(value, "papers");
  const uploading: unknown = Reflect.get(value, "uploading");
  return (
    syncModes.includes(Reflect.get(value, "mode")) &&
    syncStates.includes(Reflect.get(value, "state")) &&
    hasString(value, "message") &&
    hasString(value, "deviceId") &&
    isProblemOrNull(Reflect.get(value, "problem")) &&
    (papers === null || isPaperSyncSummary(papers)) &&
    (uploading === null || isSyncProgress(uploading)) &&
    isCount(Reflect.get(value, "foldersWaiting"))
  );
}

const googleStates: readonly unknown[] = ["unavailable", "signed-out", "signing-in", "signed-in"];

export function isGoogleAccountStatus(value: unknown): value is GoogleAccountStatus {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  return googleStates.includes(Reflect.get(value, "state")) && hasString(value, "message") && hasString(value, "email");
}

export function isLibraryChange(value: unknown): value is LibraryChange {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const origin: unknown = Reflect.get(value, "origin");
  const parts: unknown = Reflect.get(value, "parts");
  return (origin === "local" || origin === "sync") && Array.isArray(parts) && parts.every((part) => typeof part === "string");
}

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function hasOptionalString(value: object, key: string): boolean {
  const field: unknown = Reflect.get(value, key);
  return field === undefined || typeof field === "string";
}

function isPaperRecord(value: unknown): value is LibraryPaperRecord {
  if (!isObject(value)) {
    return false;
  }
  const csl: unknown = Reflect.get(value, "csl");
  return (
    hasString(value, "id") &&
    isObject(csl) &&
    hasString(csl, "type") &&
    hasString(csl, "title") &&
    typeof Reflect.get(value, "hasPdf") === "boolean" &&
    hasOptionalString(value, "doi") &&
    hasOptionalString(value, "arxivId") &&
    (Reflect.get(value, "reading") === undefined || isReadingStatus(Reflect.get(value, "reading")))
  );
}

const claimStates: readonly unknown[] = ["pending", "verified", "rejected"];

function isCollectionRecord(value: unknown): value is LibraryCollectionRecord {
  if (!isObject(value)) {
    return false;
  }
  const paperIds: unknown = Reflect.get(value, "paperIds");
  return (
    hasString(value, "id") &&
    hasString(value, "name") &&
    hasOptionalString(value, "parentId") &&
    Array.isArray(paperIds) &&
    paperIds.every((paperId) => typeof paperId === "string")
  );
}

export function isLibraryPapersSnapshot(value: unknown): value is LibraryPapersSnapshot {
  if (!isObject(value)) {
    return false;
  }
  const papers: unknown = Reflect.get(value, "papers");
  const annotations: unknown = Reflect.get(value, "annotations");
  const claims: unknown = Reflect.get(value, "claims");
  const collections: unknown = Reflect.get(value, "collections");
  return (
    Array.isArray(papers) &&
    papers.every(isPaperRecord) &&
    Array.isArray(collections) &&
    collections.every(isCollectionRecord) &&
    Array.isArray(annotations) &&
    annotations.every((each) => isObject(each) && hasString(each, "paperId")) &&
    Array.isArray(claims) &&
    claims.every((each) => isObject(each) && hasString(each, "paperId") && claimStates.includes(Reflect.get(each, "state")))
  );
}

function isTimeOrNull(value: unknown): boolean {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

export function isSyncOverview(value: unknown): value is SyncOverview {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const failures: unknown = Reflect.get(value, "failuresInARow");
  return (
    isSyncStatus(Reflect.get(value, "status")) &&
    typeof Reflect.get(value, "autoSync") === "boolean" &&
    isTimeOrNull(Reflect.get(value, "lastSyncedAt")) &&
    isTimeOrNull(Reflect.get(value, "nextSyncAt")) &&
    typeof failures === "number" &&
    Number.isInteger(failures) &&
    failures >= 0
  );
}
