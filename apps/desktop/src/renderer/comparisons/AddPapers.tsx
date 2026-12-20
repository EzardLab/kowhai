import { useState } from "react";
import type { ComparisonTable } from "../../shared/comparisons";
import { useLibraryPapers } from "../hooks/use-library-papers";
import { Button } from "../ui";
import { folderChoices, papersToAdd } from "./comparison-view";

export interface AddPapersProps {
  readonly table: ComparisonTable;
  readonly onAdd: (paperIds: readonly string[]) => Promise<boolean>;
  readonly onClose: () => void;
}

export function AddPapers({ table, onAdd, onClose }: AddPapersProps) {
  const library = useLibraryPapers();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const shown = papersToAdd({ papers: library.papers, collections: library.collections, table, folderId, query });
  const chosen = shown.filter((paper) => picked.has(paper.id)).map((paper) => paper.id);

  const toggle = (paperId: string): void => {
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(paperId)) {
        next.add(paperId);
      }
      return next;
    });
  };

  return (
    <div className="compare-add" data-testid="compare-add-panel" role="group" aria-label="加入論文">
      <div className="compare-add-filters">
        <select
          className="k-field-input"
          aria-label="從哪裡加入"
          data-testid="compare-paper-source"
          value={folderId ?? ""}
          onChange={(event) => {
            setFolderId(event.target.value === "" ? null : event.target.value);
          }}
        >
          <option value="">全部論文</option>
          {folderChoices(library.collections).map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.label}
            </option>
          ))}
        </select>
        <input
          className="k-field-input"
          aria-label="找論文"
          data-testid="compare-paper-search"
          value={query}
          placeholder="用標題、作者或 DOI 找"
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
      </div>
      {library.error === null ? null : (
        <p className="compare-error" role="alert">
          {library.error}
        </p>
      )}
      {shown.length === 0 ? (
        <p className="k-list-meta" data-testid="compare-paper-none">
          這裡沒有還沒加入的論文。
        </p>
      ) : (
        <ul className="compare-add-list">
          {shown.map((paper) => (
            <li key={paper.id}>
              <label className="compare-add-option" data-testid="compare-paper-option" data-paper-id={paper.id}>
                <input
                  type="checkbox"
                  checked={picked.has(paper.id)}
                  onChange={() => {
                    toggle(paper.id);
                  }}
                />
                <span>{paper.title}</span>
                {paper.year === undefined ? null : <span className="k-list-meta">{String(paper.year)}</span>}
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="compare-actions">
        <Button
          variant="primary"
          size="sm"
          data-testid="compare-paper-add"
          disabled={busy || chosen.length === 0}
          onClick={() => {
            setBusy(true);
            void onAdd(chosen).then((added) => {
              setBusy(false);
              if (added) {
                setPicked(new Set());
                onClose();
              }
            });
          }}
        >
          {`加入（${String(chosen.length)}）`}
        </Button>
        <Button
          size="sm"
          data-testid="compare-paper-all"
          disabled={busy || shown.length === 0}
          onClick={() => {
            setPicked(new Set(shown.map((paper) => paper.id)));
          }}
        >
          全選
        </Button>
        <Button variant="quiet" size="sm" onClick={onClose}>
          取消
        </Button>
      </div>
    </div>
  );
}
