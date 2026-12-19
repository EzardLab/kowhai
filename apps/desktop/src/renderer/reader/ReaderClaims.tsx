import type { AnnotatedReader } from "@kowhai/reader-bridge";
import type { RefObject } from "react";
import { useClaimMarks } from "../hooks/use-claim-marks";
import { usePaperClaims } from "../hooks/use-paper-claims";
import { ClaimCards } from "./ClaimCards";
import type { ShownClaim } from "./reader-claims";

export interface ReaderClaimsProps {
  readonly paperId: string;
  readonly reader: RefObject<AnnotatedReader | null>;
  readonly ready: boolean;
  readonly onError: (reason: unknown) => void;
  readonly onQuote: ((claim: ShownClaim) => void) | null;
}

export function ReaderClaims({ paperId, reader, ready, onError, onQuote }: ReaderClaimsProps) {
  const claims = usePaperClaims(paperId, onError);
  const missing = useClaimMarks(reader, ready, claims);
  if (claims.length === 0) {
    return null;
  }
  return (
    <section className="reader-claims" aria-label="這篇論文的 AI 論點">
      <div className="panel-head">
        <span className="text-label" data-testid="reader-claim-count">
          AI 論點 · {claims.length}
        </span>
      </div>
      <div className="panel-body">
        <ClaimCards
          claims={claims}
          missing={missing}
          onQuote={onQuote}
          onShow={(claim) => {
            if (reader.current?.showClaim(claim.id) === false) {
              reader.current.jumpTo(undefined, claim.page);
            }
          }}
        />
      </div>
    </section>
  );
}
