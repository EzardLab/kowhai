import { usePassingMessage } from "../hooks/use-passing-message";
import { IconButton } from "../ui";
import { copyMessage, failureMessage } from "./citation-messages";
import { CitationMessage } from "./PaperCitationActions";

export function CopyQuoteButton({ annotationId, disabled }: { readonly annotationId: string; readonly disabled: boolean }) {
  const [message, setMessage] = usePassingMessage(2500);
  return (
    <>
      <IconButton
        icon="copy"
        label="複製引文和出處"
        hint="「引文」(作者, 年份, p. 頁)"
        disabled={disabled}
        data-testid="annotation-copy-citation"
        onClick={() => {
          setMessage(null);
          window.kowhai.citations.copyQuote(annotationId).then(
            (outcome) => {
              setMessage(copyMessage("quote", outcome));
            },
            (error: unknown) => {
              setMessage(failureMessage(error));
            },
          );
        }}
      />
      <CitationMessage message={message} testId="annotation-copy-message" />
    </>
  );
}
