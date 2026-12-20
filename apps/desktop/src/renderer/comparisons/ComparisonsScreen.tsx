import { useState } from "react";
import { useComparisons } from "../hooks/use-comparisons";
import { readerJumps } from "../reader/reader-jump";
import { Button } from "../ui";
import { ComparisonEditor } from "./ComparisonEditor";
import { waitingLabel } from "./comparison-view";
import "./comparisons.css";

export function ComparisonsScreen({ onOpenReader }: { readonly onOpenReader: () => void }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [removedId, setRemovedId] = useState<string | null>(null);
  const { tables, table, error, change, exportTable } = useComparisons(selectedId);
  const shownId = selectedId ?? tables?.find((each) => each.id !== removedId)?.id ?? null;
  if (selectedId === null && shownId !== null) {
    setSelectedId(shownId);
  }

  const create = (): void => {
    if (name.trim() === "") {
      return;
    }
    void change({ kind: "create", name }).then((outcome) => {
      if (outcome.ok) {
        setName("");
        setSelectedId(outcome.id);
      }
    });
  };

  return (
    <section className="screen compare-screen" aria-label="比較表" data-testid="compare-screen">
      <div className="compare-layout">
        <aside className="compare-list" aria-label="所有比較表">
          <form
            className="compare-new"
            onSubmit={(event) => {
              event.preventDefault();
              create();
            }}
          >
            <input
              className="k-field-input"
              aria-label="新比較表的名稱"
              data-testid="compare-new-name"
              value={name}
              maxLength={200}
              placeholder="新比較表的名稱"
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
            <Button variant="primary" size="sm" type="submit" data-testid="compare-create" disabled={name.trim() === ""}>
              建立
            </Button>
          </form>
          <ul className="compare-tables">
            {(tables ?? []).map((each) => (
              <li key={each.id}>
                <button
                  type="button"
                  className="compare-table-item"
                  data-testid="compare-table-item"
                  data-comparison-id={each.id}
                  aria-current={each.id === shownId ? "true" : undefined}
                  onClick={() => {
                    setSelectedId(each.id);
                  }}
                >
                  <span className="compare-table-name">{each.name}</span>
                  <span className="k-list-meta">{`${String(each.papers)} 篇 · ${String(each.questions)} 個問題`}</span>
                  {each.waiting === 0 ? null : (
                    <span className="compare-waiting" data-testid="compare-waiting">
                      {waitingLabel(each.waiting)}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <div className="compare-main">
          {error === null ? null : (
            <p className="compare-error" role="alert" data-testid="compare-error">
              {error}
            </p>
          )}
          {tables === null || (table === null && tables.some((each) => each.id === shownId)) ? (
            <p className="k-list-meta">載入中…</p>
          ) : table === null ? (
            <div className="compare-empty" data-testid="compare-empty">
              <h1 className="text-title">比較表</h1>
              <p className="k-list-meta">把幾篇論文放在同一張表，每一欄是你想問的問題，例如方法、資料集和結果。先在左邊取個名字建立一張。</p>
            </div>
          ) : (
            <ComparisonEditor
              key={table.id}
              table={table}
              change={change}
              exportTable={exportTable}
              openPage={(cell, title) => {
                onOpenReader();
                readerJumps.request({ paperId: cell.paperId, paperTitle: title, page: cell.page - 1 });
              }}
              onRemoved={() => {
                setRemovedId(table.id);
                setSelectedId(null);
              }}
            />
          )}
        </div>
      </div>
    </section>
  );
}
