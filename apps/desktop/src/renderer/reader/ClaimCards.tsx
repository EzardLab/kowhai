import { AnnotationItem, IconButton, ReviewBadge, Tag } from "../ui";
import { PendingClaimActions } from "./PendingClaimActions";
import { quoteIsDoubtful, type ShownClaim } from "./reader-claims";

export interface ClaimCardsProps {
  readonly claims: readonly ShownClaim[];
  readonly missing: ReadonlySet<string>;
  readonly onFormChange: (claimId: string, open: boolean) => void;
  readonly onShow: (claim: ShownClaim) => void;
  readonly onQuote: ((claim: ShownClaim) => void) | null;
}

export function ClaimCards({ claims, missing, onFormChange, onShow, onQuote }: ClaimCardsProps) {
  return (
    <ul className="annotation-list" data-testid="reader-claims">
      {claims.map((claim) => {
        const pending = claim.state === "pending";
        const unmarked = quoteIsDoubtful(claim) || missing.has(claim.id);
        const page = `第 ${String(claim.page + 1)} 頁`;
        const go = (
          <IconButton
            icon="goTo"
            label={`前往${page}的這則論點`}
            data-testid="reader-claim-go"
            onClick={() => {
              onShow(claim);
            }}
          />
        );
        return (
          <li key={claim.id} data-testid="reader-claim" data-id={claim.id} data-state={claim.state} data-marked={unmarked ? "no" : "yes"}>
            <AnnotationItem
              color="anno-green"
              reader="agent"
              author="AI"
              page={page}
              quote={claim.text}
              note={`原文：${claim.quote.exact}`}
              pending={pending}
              status={
                <>
                  {unmarked ? <Tag tone="danger">引文不符</Tag> : null}
                  <ReviewBadge state={pending ? "pending" : "confirmed"}>{pending ? "待確認" : "已確認"}</ReviewBadge>
                </>
              }
            />
            {pending ? (
              <PendingClaimActions
                claim={claim}
                onFormChange={(open) => {
                  onFormChange(claim.id, open);
                }}
              >
                {go}
              </PendingClaimActions>
            ) : (
              <div className="annotation-actions">
                {go}
                <IconButton
                  icon="quote"
                  label="引用到筆記"
                  disabled={onQuote === null}
                  data-testid="reader-claim-quote"
                  onClick={() => {
                    onQuote?.(claim);
                  }}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
