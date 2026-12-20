import { useState, type ReactNode } from "react";
import type { ComparisonColumn, ComparisonRow, ComparisonTable } from "../../shared/comparisons";
import { Button } from "../ui";
import { ComparisonCell, type CellActions } from "./ComparisonCell";
import { cellAt } from "./comparison-view";

export interface ComparisonGridProps {
  readonly table: ComparisonTable;
  readonly actions: CellActions;
  readonly rewriteQuestion: (questionId: string, text: string) => Promise<boolean>;
  readonly removeQuestion: (questionId: string) => Promise<boolean>;
  readonly removePaper: (paperId: string) => Promise<boolean>;
  readonly rowTools?: (row: ComparisonRow) => ReactNode;
}

function RemoveButton({
  testId,
  label,
  title,
  remove,
}: {
  readonly testId: string;
  readonly label: string;
  readonly title: string;
  readonly remove: () => Promise<boolean>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!asking) {
    return (
      <Button
        variant="quiet"
        size="sm"
        data-testid={testId}
        title={title}
        onClick={() => {
          setAsking(true);
        }}
      >
        {label}
      </Button>
    );
  }
  return (
    <>
      <Button
        variant="danger"
        size="sm"
        data-testid={`${testId}-confirm`}
        title="已確認或改過的答案也會一起刪掉"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void remove().then((done) => {
            setBusy(false);
            if (!done) {
              setAsking(false);
            }
          });
        }}
      >
        {`確定${label}`}
      </Button>
      <Button
        variant="quiet"
        size="sm"
        data-testid={`${testId}-cancel`}
        disabled={busy}
        onClick={() => {
          setAsking(false);
        }}
      >
        取消
      </Button>
    </>
  );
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
            <RemoveButton testId="compare-question-remove" label="刪除" title="刪除這一欄和它的答案" remove={remove} />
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

export function ComparisonGrid({ table, actions, rewriteQuestion, removeQuestion, removePaper, rowTools }: ComparisonGridProps) {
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
                <span className="compare-row-tools">
                  {rowTools?.(row)}
                  <RemoveButton testId="compare-row-remove" label="移出" title="把這篇和它的答案移出比較表" remove={() => removePaper(row.paperId)} />
                </span>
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
