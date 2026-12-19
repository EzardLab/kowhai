import type { ReaderTabsControl } from "../hooks/use-reader-tabs";
import { Button, IconButton } from "../ui";
import { pageLabel, readerJumps } from "./reader-jump";

interface ReaderMessagesProps {
  readonly reader: ReaderTabsControl;
  readonly onPickPdf: () => void;
}

export function ReaderMessages({ reader, onPickPdf }: ReaderMessagesProps) {
  const { notice, error, askedJump } = reader;
  return (
    <>
      {notice === null && error === null ? null : (
        <div className="reader-messages">
          {notice === null ? null : (
            <span className="reader-notice" data-testid="reader-notice" role="status">
              {notice}
            </span>
          )}
          {error === null ? null : (
            <span className="reader-error" data-testid="reader-error" role="alert">
              {error}
            </span>
          )}
          <IconButton icon="close" label="關閉訊息" data-testid="reader-message-close" onClick={reader.dismiss} />
        </div>
      )}
      {askedJump === null ? null : (
        <div className="reader-jump" data-testid="reader-jump" role="status">
          <span className="reader-jump-text">
            要跳到「{askedJump.paperTitle}」{pageLabel(askedJump.page)}，請開啟這篇論文的 PDF。
          </span>
          <Button variant="primary" size="sm" onClick={onPickPdf}>
            開啟這篇的 PDF
          </Button>
          <Button
            variant="quiet"
            size="sm"
            data-testid="reader-jump-cancel"
            onClick={() => {
              readerJumps.drop();
            }}
          >
            取消
          </Button>
        </div>
      )}
    </>
  );
}
