import { createPendingStore, type PendingStore } from "./pending-store";

export interface ReaderJump {
  readonly paperId: string;
  readonly paperTitle: string;
  readonly annotationId?: string;
  readonly page: number;
}

export type JumpStore = PendingStore<ReaderJump>;

export function createJumpStore(): JumpStore {
  return createPendingStore<ReaderJump>();
}

export const readerJumps: JumpStore = createJumpStore();

export function jumpFits(jump: ReaderJump | null, paperId: string | undefined): jump is ReaderJump {
  return jump !== null && paperId !== undefined && jump.paperId === paperId;
}

export function pageLabel(page: number): string {
  return `第 ${String(page + 1)} 頁`;
}
