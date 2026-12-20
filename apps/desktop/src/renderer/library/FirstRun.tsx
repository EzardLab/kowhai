import { firstRunAiLine, shownFirstRunSteps, type FirstRunGoal, type ImportField } from "./first-run";
import "./first-run.css";

export interface FirstRunProps {
  readonly onPickPdf: () => void;
  readonly onImport: ((field: ImportField) => void) | undefined;
}

export function FirstRun({ onPickPdf, onImport }: FirstRunProps) {
  const go = (goal: FirstRunGoal): void => {
    if (goal.kind === "open-pdf") {
      onPickPdf();
    } else {
      onImport?.(goal.field);
    }
  };
  return (
    <div className="first-run" data-testid="library-empty">
      <p className="text-heading first-run-title">歡迎使用 Kowhai</p>
      <p className="first-run-body">書庫還沒有論文。從下面任一種方式開始：</p>
      <div className="first-run-steps">
        {shownFirstRunSteps(onImport !== undefined).map((step) => (
          <button
            key={step.id}
            type="button"
            className="first-run-step"
            data-testid={`first-run-${step.id}`}
            onClick={() => {
              go(step.goal);
            }}
          >
            <span className="first-run-step-title">{step.title}</span>
            <span className="first-run-step-detail">{step.detail}</span>
          </button>
        ))}
      </div>
      <p className="first-run-ai" data-testid="first-run-ai">
        {firstRunAiLine}
      </p>
      <p className="first-run-hint">
        按 <kbd className="first-run-kbd">?</kbd> 看所有快捷鍵。
      </p>
    </div>
  );
}
