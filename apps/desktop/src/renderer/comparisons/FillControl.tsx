import { useState } from "react";
import type { ComparisonFill } from "../../shared/comparisons";
import { Button } from "../ui";
import { fillStatus } from "./comparison-view";

export interface FillControlProps {
  readonly testId: string;
  readonly title: string;
  readonly fill: ComparisonFill | undefined;
  readonly blocked: string | undefined;
  readonly size?: "sm" | "md";
  readonly start: () => Promise<void>;
  readonly stop: (taskId: string) => Promise<void>;
}

export function FillControl({ testId, title, fill, blocked, size = "md", start, stop }: FillControlProps) {
  const [busy, setBusy] = useState(false);
  const run = (action: Promise<void>): void => {
    setBusy(true);
    void action.finally(() => {
      setBusy(false);
    });
  };
  if (fill !== undefined) {
    return (
      <span className="compare-fill" data-testid={`${testId}-state`} data-state={fill.state}>
        <span className="k-list-meta" role="status" data-testid={`${testId}-status`}>
          {fillStatus(fill)}
        </span>
        <Button
          variant="quiet"
          size="sm"
          data-testid={`${testId}-stop`}
          disabled={busy}
          onClick={() => {
            run(stop(fill.taskId));
          }}
        >
          停止
        </Button>
      </span>
    );
  }
  return (
    <Button
      size={size}
      data-testid={testId}
      title={blocked ?? title}
      disabled={blocked !== undefined || busy}
      onClick={() => {
        run(start());
      }}
    >
      請 AI 填寫
    </Button>
  );
}
