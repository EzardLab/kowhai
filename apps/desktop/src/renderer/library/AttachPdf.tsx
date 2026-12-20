import { useRef, useState, type ChangeEvent } from "react";
import type { AttachPdfResult } from "../../shared/import-api";
import { Button } from "../ui";
import { afterAttach, attachFailed, attachPdfLine, showAttachPdf, type AttachPdfState } from "./attach-pdf";

export type AttachPdfHandler = (paperId: string, file: File) => Promise<AttachPdfResult>;

export function AttachPdf({ paperId, hasPdf, onAttach }: { readonly paperId: string; readonly hasPdf: boolean; readonly onAttach: AttachPdfHandler }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<AttachPdfState>({ kind: "idle" });
  if (!showAttachPdf(hasPdf, state)) {
    return null;
  }
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file === undefined) {
      return;
    }
    setState({ kind: "attaching", fileName: file.name });
    void onAttach(paperId, file).then(
      (result) => {
        setState(afterAttach(file.name, result));
      },
      (error: unknown) => {
        setState(attachFailed(error));
      },
    );
  };
  const line = attachPdfLine(state);
  return (
    <>
      {hasPdf ? null : (
        <div className="paper-detail-row">
          <Button
            variant="secondary"
            size="sm"
            data-testid="paper-attach-pdf"
            disabled={state.kind === "attaching"}
            onClick={() => {
              input.current?.click();
            }}
          >
            加入 PDF
          </Button>
          <input
            ref={input}
            className="visually-hidden"
            data-testid="paper-attach-pdf-file"
            type="file"
            accept="application/pdf,.pdf"
            tabIndex={-1}
            aria-label="選擇這篇論文的 PDF"
            onChange={choose}
          />
        </div>
      )}
      {line === null ? null : (
        <p className="paper-detail-source" role="status" data-testid="paper-attach-pdf-report" data-state={state.kind}>
          {line}
        </p>
      )}
    </>
  );
}
