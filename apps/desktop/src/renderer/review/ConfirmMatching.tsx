import { useState } from "react";
import { Button } from "../ui";
import { confirmEach, type ConfirmFailures } from "./confirm-each";

export function ConfirmMatching({ ids }: { readonly ids: readonly string[] }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState<ConfirmFailures | null>(null);

  if (ids.length < 2 && !busy && failures === null) {
    return null;
  }

  const confirmAll = async (): Promise<void> => {
    setAsking(false);
    setBusy(true);
    setFailures(null);
    setFailures(await confirmEach(ids, (id) => window.kowhai.review.confirm(id)));
    setBusy(false);
  };

  return (
    <div className="confirm-matching">
      {busy ? (
        <span role="status">正在確認…</span>
      ) : ids.length < 2 ? null : asking ? (
        <div className="confirm-matching-ask" role="group" aria-label="一次確認引文相符的論點" data-testid="claims-confirm-matching-ask">
          <span>{`要確認這 ${String(ids.length)} 則論點嗎？引文在原文裡找得到，不代表 AI 的解讀正確。`}</span>
          <Button
            variant="primary"
            size="sm"
            data-testid="claims-confirm-matching-yes"
            onClick={() => {
              void confirmAll();
            }}
          >
            {`確認 ${String(ids.length)} 則`}
          </Button>
          <Button
            variant="quiet"
            size="sm"
            data-testid="claims-confirm-matching-cancel"
            onClick={() => {
              setAsking(false);
            }}
          >
            取消
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          data-testid="claims-confirm-matching"
          onClick={() => {
            setAsking(true);
          }}
        >
          {`確認引文相符的 ${String(ids.length)} 則`}
        </Button>
      )}
      {failures === null ? null : (
        <p className="reader-claim-error" role="alert" data-testid="claims-confirm-matching-error">
          {`${String(failures.count)} 則沒有確認：${failures.message}`}
        </p>
      )}
    </div>
  );
}
