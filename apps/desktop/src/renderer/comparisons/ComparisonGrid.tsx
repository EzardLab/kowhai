import { useState } from "react";
import type { ComparisonColumn, ComparisonTable } from "../../shared/comparisons";
import { Button } from "../ui";
import { ComparisonCell, type CellActions } from "./ComparisonCell";
import { cellAt } from "./comparison-view";

export interface ComparisonGridProps {
  readonly table: ComparisonTable;
  readonly actions: CellActions;
  readonly rewriteQuestion: (questionId: string, text: string) => Promise<boolean>;
  readonly removeQuestion: (questionId: string) => Promise<boolean>;
  readonly removePaper: (paperId: string) => Promise<boolean>;
}

function QuestionHead({
  column,
  rewrite,
  remove,
}: {
  readonly column: ComparisonColumn;
  readonly rewrite: (text: string) => Promise<boolean>;
  readonly remove: () => Promise<boolean>;
}) {
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: Promise<boolean>): Promise<void> => {
    setBusy(true);
    if (await action) {
      setText(null);
    }
    setBusy(false);
  };
  return (
    <th scope="col" className="compare-question" data-testid="compare-question" data-question-id={column.id}>
      {text === null ? (
        <>
          <span className="compare-question-text" data-testid="compare-question-text">
            {column.text}
          </span>
          <span className="compare-question-actions">
            <Button
              variant="quiet"
              size="sm"
              data-testid="compare-question-edit"
              title="改寫這個問題"
              onClick={() => {
                setText(column.text);
              }}
            >
              改寫
            </Button>
            <Button variant="quiet" size="sm" data-testid="compare-question-remove" title="刪除這一欄和它的答案" disabled={busy} onClick={() => void run(remove())}>
              刪除
            </Button>
          </span>
        </>
      ) : (
        <form
          className="compare-question-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim() !== "" && text.trim() !== column.text) {
              void run(rewrite(text));
            }
          }}
        >
          <input
            className="k-field-input"
            aria-label="改寫問題"
            data-testid="compare-question-rewrite"
            value={text}
            maxLength={500}
            autoFocus
            onChange={(event) => {
              setText(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setText(null);
              }
            }}
          />
          <p className="k-list-meta">改寫後會變成新的一欄，這一欄的答案會清掉。</p>
          <Button variant="primary" size="sm" type="submit" data-testid="compare-question-save" disabled={busy || text.trim() === "" || text.trim() === column.text}>
            改寫
          </Button>
          <Button
            variant="quiet"
            size="sm"
            onClick={() => {
              setText(null);
            }}
          >
            取消
          </Button>
        </form>
      )}
    </th>
  );
}

export function ComparisonGrid({ table, actions, rewriteQuestion, removeQuestion, removePaper }: ComparisonGridProps) {
  return (
    <div className="compare-grid-scroll">
      <table className="compare-grid" data-testid="compare-grid">
        <thead>
          <tr>
            <th scope="col" className="compare-paper-head">
              論文
            </th>
            {table.columns.map((column) => (
              <QuestionHead
                key={column.id}
                column={column}
                rewrite={(text) => rewriteQuestion(column.id, text)}
                remove={() => removeQuestion(column.id)}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.paperId} data-testid="compare-row" data-paper-id={row.paperId}>
              <th scope="row" className="compare-paper">
                <span data-testid="compare-row-title">{row.title}</span>
                <Button
                  variant="quiet"
                  size="sm"
                  data-testid="compare-row-remove"
                  title="把這篇移出比較表"
                  onClick={() => void removePaper(row.paperId)}
                >
                  移出
                </Button>
              </th>
              {table.columns.map((column) => (
                <ComparisonCell key={column.id} paperId={row.paperId} questionId={column.id} content={cellAt(table, row.paperId, column.id)} actions={actions} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
