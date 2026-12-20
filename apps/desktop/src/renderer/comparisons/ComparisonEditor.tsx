import { useState } from "react";
import type { ComparisonAction, ComparisonCellView, ComparisonExportFormat, ComparisonExportOutcome, ComparisonOutcome, ComparisonTable } from "../../shared/comparisons";
import { Button } from "../ui";
import { useComparisonFills } from "../hooks/use-comparison-fills";
import { AddPapers } from "./AddPapers";
import { ComparisonGrid } from "./ComparisonGrid";
import { exportNotice, fillBlockReason, fillNotice, fillsFor, noPdfRow, tableFillBlock } from "./comparison-view";
import { FillControl } from "./FillControl";

export interface ComparisonEditorProps {
  readonly table: ComparisonTable;
  readonly change: (action: ComparisonAction) => Promise<ComparisonOutcome>;
  readonly exportTable: (format: ComparisonExportFormat) => Promise<ComparisonExportOutcome>;
  readonly openPage: (cell: ComparisonCellView, title: string) => void;
  readonly onRemoved: () => void;
}

function NameHead({ table, rename }: { readonly table: ComparisonTable; readonly rename: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState<string | null>(null);
  if (name === null) {
    return (
      <div className="compare-title">
        <h1 className="text-title" data-testid="compare-name">
          {table.name}
        </h1>
        <Button
          variant="quiet"
          size="sm"
          data-testid="compare-rename"
          onClick={() => {
            setName(table.name);
          }}
        >
          改名
        </Button>
      </div>
    );
  }
  return (
    <form
      className="compare-title"
      onSubmit={(event) => {
        event.preventDefault();
        void rename(name).then((done) => {
          if (done) {
            setName(null);
          }
        });
      }}
    >
      <input
        className="k-field-input"
        aria-label="比較表名稱"
        data-testid="compare-rename-input"
        value={name}
        maxLength={200}
        autoFocus
        onChange={(event) => {
          setName(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setName(null);
          }
        }}
      />
      <Button variant="primary" size="sm" type="submit" data-testid="compare-rename-save" disabled={name.trim() === ""}>
        存檔
      </Button>
      <Button
        variant="quiet"
        size="sm"
        onClick={() => {
          setName(null);
        }}
      >
        取消
      </Button>
    </form>
  );
}

export function ComparisonEditor({ table, change, exportTable, openPage, onRemoved }: ComparisonEditorProps) {
  const [adding, setAdding] = useState(false);
  const [question, setQuestion] = useState("");
  const [removing, setRemoving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const done = async (action: ComparisonAction): Promise<boolean> => (await change(action)).ok;
  const titleOf = (paperId: string): string => table.rows.find((row) => row.paperId === paperId)?.title ?? "";
  const ai = useComparisonFills();
  const fills = fillsFor(ai.fills, table.id);
  const noQuestions = table.columns.length === 0 ? fillBlockReason("no-questions") : undefined;
  const startFill = async (paperId?: string): Promise<void> => {
    setNotice(null);
    setNotice(fillNotice(await ai.fill(table.id, paperId)));
  };

  const exportAs = (format: ComparisonExportFormat): void => {
    setNotice(null);
    void exportTable(format).then((outcome) => {
      setNotice(exportNotice(outcome));
    });
  };

  return (
    <div className="compare-editor" data-testid="compare-editor" data-comparison-id={table.id}>
      <header className="compare-head">
        <NameHead table={table} rename={(name) => done({ kind: "rename", id: table.id, name })} />
        <div className="compare-toolbar">
          <FillControl
            testId="compare-fill"
            title="請 AI 讀每篇論文的 PDF，填寫空著的格子。答案會先等你確認。"
            fill={fills.table}
            blocked={fillBlockReason(tableFillBlock(table))}
            start={() => startFill()}
            stop={ai.stop}
          />
          <Button
            data-testid="compare-add-papers"
            aria-expanded={adding}
            onClick={() => {
              setAdding((current) => !current);
            }}
          >
            加入論文
          </Button>
          <Button
            data-testid="compare-export-csv"
            onClick={() => {
              exportAs("csv");
            }}
          >
            匯出 CSV
          </Button>
          <Button
            data-testid="compare-export-md"
            onClick={() => {
              exportAs("markdown");
            }}
          >
            匯出 Markdown
          </Button>
          {removing ? (
            <>
              <Button
                variant="danger"
                data-testid="compare-remove-confirm"
                onClick={() =>
                  void done({ kind: "remove", id: table.id }).then((removed) => {
                    if (removed) {
                      onRemoved();
                    }
                  })
                }
              >
                確定刪除
              </Button>
              <Button
                variant="quiet"
                onClick={() => {
                  setRemoving(false);
                }}
              >
                取消
              </Button>
            </>
          ) : (
            <Button
              variant="quiet"
              data-testid="compare-remove"
              onClick={() => {
                setRemoving(true);
              }}
            >
              刪除比較表
            </Button>
          )}
        </div>
      </header>
      {notice === null ? null : (
        <p className="k-list-meta" role="status" data-testid="compare-notice">
          {notice}
        </p>
      )}
      {adding ? (
        <AddPapers
          table={table}
          onAdd={(paperIds) => done({ kind: "add-papers", id: table.id, paperIds })}
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
      <form
        className="compare-question-new"
        onSubmit={(event) => {
          event.preventDefault();
          if (question.trim() !== "") {
            void done({ kind: "add-question", id: table.id, text: question }).then((added) => {
              if (added) {
                setQuestion("");
              }
            });
          }
        }}
      >
        <input
          className="k-field-input"
          aria-label="新的問題"
          data-testid="compare-question-input"
          value={question}
          maxLength={500}
          placeholder="例如：用什麼方法？用哪個資料集？"
          onChange={(event) => {
            setQuestion(event.target.value);
          }}
        />
        <Button type="submit" data-testid="compare-question-add" disabled={question.trim() === ""}>
          新增問題
        </Button>
      </form>
      {table.rows.length === 0 || table.columns.length === 0 ? (
        <p className="k-list-meta" data-testid="compare-hint">
          {table.rows.length === 0 ? "先加入要比較的論文。" : "再寫下要比較的問題，每個問題是一欄。"}
        </p>
      ) : null}
      {table.rows.length === 0 && table.columns.length === 0 ? null : (
        <ComparisonGrid
          table={table}
          actions={{
            confirm: (cellId, text) => done(text === undefined ? { kind: "confirm", cellId } : { kind: "confirm", cellId, text }),
            reject: (cellId, reason) => done({ kind: "reject", cellId, reason }),
            openPage: (cell) => {
              openPage(cell, titleOf(cell.paperId));
            },
          }}
          rewriteQuestion={(questionId, text) => done({ kind: "replace-question", id: table.id, questionId, text })}
          removeQuestion={(questionId) => done({ kind: "remove-question", id: table.id, questionId })}
          removePaper={(paperId) => done({ kind: "remove-papers", id: table.id, paperIds: [paperId] })}
          rowTools={(row) =>
            row.hasPdf ? (
              <FillControl
                testId="compare-row-fill"
                size="sm"
                title="請 AI 讀這篇的 PDF，填寫這一列空著的格子。"
                fill={fills.rows.get(row.paperId)}
                blocked={noQuestions}
                start={() => startFill(row.paperId)}
                stop={ai.stop}
              />
            ) : (
              <span className="k-list-meta" data-testid="compare-row-no-pdf">
                {noPdfRow}
              </span>
            )
          }
        />
      )}
    </div>
  );
}
