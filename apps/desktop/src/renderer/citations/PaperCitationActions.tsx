import { usePassingMessage, type PassingMessage } from "../hooks/use-passing-message";
import { Button } from "../ui";
import { copyCitation, exportMessage, failureMessage } from "./citation-messages";
import "./citations.css";

export function CitationMessage({ message, testId }: { readonly message: PassingMessage | null; readonly testId: string }) {
  if (message === null) {
    return null;
  }
  return (
    <p className={message.failed ? "citation-message citation-message-failed" : "citation-message"} role={message.failed ? "alert" : "status"} data-testid={testId}>
      {message.text}
    </p>
  );
}

export function PaperCitationActions({ paperId }: { readonly paperId: string }) {
  const [message, setMessage] = usePassingMessage(3000);
  const exportNote = (): void => {
    setMessage(null);
    window.kowhai.citations.exportNote(paperId).then(
      (outcome) => {
        setMessage(exportMessage(outcome));
      },
      (error: unknown) => {
        setMessage(failureMessage(error));
      },
    );
  };
  return (
    <>
      <p className="text-label">引用與匯出</p>
      <div className="paper-detail-row" data-testid="paper-citation-actions">
        <Button
          variant="secondary"
          size="sm"
          data-testid="paper-copy-apa"
          onClick={() => {
            copyCitation(paperId, "apa", setMessage);
          }}
        >
          複製 APA
        </Button>
        <Button
          variant="secondary"
          size="sm"
          data-testid="paper-copy-bibtex"
          onClick={() => {
            copyCitation(paperId, "bibtex", setMessage);
          }}
        >
          複製 BibTeX
        </Button>
        <Button variant="secondary" size="sm" data-testid="paper-export-note" onClick={exportNote}>
          匯出筆記 (.md)
        </Button>
      </div>
      <CitationMessage message={message} testId="citation-message" />
    </>
  );
}
