import { createHash } from "node:crypto";
import type { ArrangeReport, CollectionPlace, PaperPlace } from "./drive-folders";

export interface RemotePaperFile {
  readonly id: string;
  readonly sha256: string;
  readonly version: string;
}

export interface RemotePaperFiles {
  listPaperFiles(): Promise<readonly RemotePaperFile[]>;
  readPaperFile(id: string): Promise<Uint8Array>;
  createPaperFile(sha256: string, content: Uint8Array): Promise<RemotePaperFile>;
  arrange?(places: readonly PaperPlace[], collections?: readonly CollectionPlace[]): Promise<ArrangeReport>;
}

const sha256Pattern = /^[0-9a-f]{64}$/;
const fileNamePattern = /^([0-9a-f]{64})\.pdf$/;

export function isSha256(value: string): boolean {
  return sha256Pattern.test(value);
}

export function sha256Of(content: Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

export function paperFileName(sha256: string): string {
  if (!isSha256(sha256)) {
    throw new RangeError(`Not a sha256 in lower-case hex: ${sha256}`);
  }
  return `${sha256}.pdf`;
}

export function sha256FromPaperFileName(name: string): string | undefined {
  return fileNamePattern.exec(name)?.[1];
}
