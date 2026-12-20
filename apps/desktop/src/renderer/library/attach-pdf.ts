import type { AttachPdfResult } from "../../shared/import-api";

export type AttachPdfState =
  | { readonly kind: "idle" }
  | { readonly kind: "attaching"; readonly fileName: string }
  | { readonly kind: "attached"; readonly fileName: string }
  | { readonly kind: "refused"; readonly message: string };

export function afterAttach(fileName: string, result: AttachPdfResult): AttachPdfState {
  return result.ok ? { kind: "attached", fileName } : { kind: "refused", message: result.message };
}

export function attachFailed(error: unknown): AttachPdfState {
  return { kind: "refused", message: error instanceof Error ? error.message : String(error) };
}

export function attachPdfLine(state: AttachPdfState): string | null {
  switch (state.kind) {
    case "idle":
      return null;
    case "attaching":
      return `正在加入「${state.fileName}」…`;
    case "attached":
      return `已加入「${state.fileName}」，可以開始閱讀。`;
    case "refused":
      return `沒有加入：${state.message}`;
  }
}

export function showAttachPdf(hasPdf: boolean, state: AttachPdfState): boolean {
  return !hasPdf || state.kind !== "idle";
}
