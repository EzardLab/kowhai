import type { AnnotatedReader } from "@kowhai/reader-bridge";
import { useState, type RefObject } from "react";
import { useClaimMarks } from "../hooks/use-claim-marks";
import { usePaperClaims } from "../hooks/use-paper-claims";
import { ConfirmMatching } from "../review/ConfirmMatching";
import { quoteFound } from "../review/review-view";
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
  const [openForms, setOpenForms] = useState<ReadonlySet<string>>(new Set());
  if (claims.length === 0) {
    return null;
  }
  const matching = claims.filter((claim) => claim.state === "pending" && quoteFound(claim.quoteCheck) && !missing.has(claim.id) && !openForms.has(claim.id));
  return (
    <section className="reader-claims" aria-label="這篇論文的 AI 論點">
      <div className="panel-head">
        <span className="text-label" data-testid="reader-claim-count">
          AI 論點 · {claims.length}
        </span>
      </div>
      <div className="panel-body">
        <ConfirmMatching ids={matching.map((claim) => claim.id)} />
        <ClaimCards
          claims={claims}
          missing={missing}
          onFormChange={(claimId, open) => {
            setOpenForms((current) => new Set(open ? [...current, claimId] : [...current].filter((each) => each !== claimId)));
          }}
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
