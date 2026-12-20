import { searchShortcutLabel } from "@kowhai/reader-bridge";
import { useRef, useState, type KeyboardEvent } from "react";
import type { SearchHit, Snippet } from "../../shared/search";
import { useSearch } from "../hooks/use-search";
import { useSearchPalette } from "../hooks/use-search-palette";
import { ReviewBadge } from "../ui";
import { classes } from "../ui/classes";
import { goToTarget, readerStores } from "./search-go";
import { searchPalette } from "./search-palette";
import { groupHits, hitKey, hitMeta, orderedHits, searchStatus, searchTarget, stepSelection } from "./search-view";
import "./search.css";

export interface SearchPaletteProps {
  readonly onShowReader: () => void;
}

export function SearchPalette({ onShowReader }: SearchPaletteProps) {
  const open = useSearchPalette(searchPalette, window.kowhai.platform);
  return open ? <SearchDialog onShowReader={onShowReader} /> : null;
}

function SnippetText({ snippet }: { readonly snippet: Snippet }) {
  return (
    <span className="search-hit-text" data-testid="search-hit-text">
      {snippet.before}
      <mark>{snippet.match}</mark>
      {snippet.after}
    </span>
  );
}

function HitRow({ hit }: { readonly hit: SearchHit }) {
  return (
    <>
      <SnippetText snippet={hit.snippet} />
      <span className="search-hit-meta" data-testid="search-hit-meta">
        {hitMeta(hit)}
        {hit.kind === "claim" ? (
          <span data-testid="search-hit-badge">
            <ReviewBadge state={hit.confirmed ? "confirmed" : "pending"}>{hit.confirmed ? "已確認" : "待確認"}</ReviewBadge>
          </span>
        ) : null}
      </span>
    </>
  );
}

function SearchDialog({ onShowReader }: SearchPaletteProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const results = useSearch(query);
  const list = useRef<HTMLDivElement>(null);
  const groups = groupHits(results.hits);
  const ordered = orderedHits(groups);
  const current = ordered.length === 0 ? -1 : Math.min(selected, ordered.length - 1);
  const status = searchStatus({ query, hits: ordered.length, searching: results.searching, pdf: results.pdf, error: results.error, shortcut: searchShortcutLabel(window.kowhai.platform) });

  const go = (hit: SearchHit) => {
    searchPalette.close();
    goToTarget(searchTarget(hit), readerStores, onShowReader);
  };

  const select = (index: number) => {
    setSelected(index);
    list.current?.querySelector(`[data-index="${String(index)}"]`)?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        select(stepSelection(current, ordered.length, event.key === "ArrowDown" ? 1 : -1));
        return;
      case "Enter": {
        const hit = ordered[current];
        if (hit !== undefined) {
          event.preventDefault();
          go(hit);
        }
        return;
      }
      case "Escape":
        event.preventDefault();
        searchPalette.close();
    }
  };

  return (
    <div
      className="search-backdrop"
      data-testid="search-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          searchPalette.close();
        }
      }}
    >
      <div className="search-palette" role="dialog" aria-modal="true" aria-label="搜尋全部" data-testid="search-palette">
        <input
          className="search-input"
          data-testid="search-input"
          type="search"
          role="combobox"
          aria-expanded={ordered.length > 0}
          aria-controls="search-results"
          aria-activedescendant={current < 0 ? undefined : `search-hit-${String(current)}`}
          aria-label="搜尋全部"
          placeholder="搜尋論文、標註、筆記、AI 論點、PDF 內文"
          maxLength={200}
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
          }}
          onKeyDown={onKeyDown}
          onBlur={(event) => {
            const input = event.currentTarget;
            const next = event.relatedTarget;
            if (next instanceof Node && input.parentElement?.contains(next) === true) {
              return;
            }
            window.requestAnimationFrame(() => {
              if (input.isConnected) {
                input.focus();
              }
            });
          }}
        />
        <div id="search-results" ref={list} className="search-results" role="listbox" aria-label="搜尋結果" data-testid="search-results">
          {groups.map((group) => (
            <div key={group.kind} className="search-group" role="group" aria-label={group.label} data-testid={`search-group-${group.kind}`}>
              <div className="search-group-label" aria-hidden="true">
                {group.label}
              </div>
              {group.hits.map(({ hit, index }) => (
                <div
                  key={hitKey(hit)}
                  id={`search-hit-${String(index)}`}
                  className={classes("search-hit", index === current && "search-hit-on")}
                  role="option"
                  aria-selected={index === current}
                  data-testid="search-hit"
                  data-kind={hit.kind}
                  data-index={index}
                  onMouseMove={() => {
                    if (index !== current) {
                      setSelected(index);
                    }
                  }}
                  onMouseDown={(event) => {
                    event.preventDefault();
                  }}
                  onClick={() => {
                    go(hit);
                  }}
                >
                  <HitRow hit={hit} />
                </div>
              ))}
            </div>
          ))}
        </div>
        {status === "" ? null : (
          <p className="search-status" role="status" data-testid="search-status">
            {status}
          </p>
        )}
      </div>
    </div>
  );
}
