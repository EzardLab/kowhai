import type { LibraryPaper } from "../library/papers";
import { shelfPapers } from "./reader-shelf";

interface ReaderShelfProps {
  readonly papers: readonly LibraryPaper[];
  readonly onOpen: (paperId: string) => void;
}

export function ReaderShelf({ papers, onOpen }: ReaderShelfProps) {
  const shelf = shelfPapers(papers);
  if (shelf.shown.length === 0) {
    return null;
  }
  return (
    <section className="reader-shelf" data-testid="reader-shelf" aria-label="書庫裡的論文">
      <h3 className="reader-shelf-title">或從書庫開啟</h3>
      <ul className="reader-shelf-list">
        {shelf.shown.map((paper) => (
          <li key={paper.id}>
            <button type="button" className="reader-shelf-paper" data-testid="reader-shelf-paper" onClick={() => {
                onOpen(paper.id);
              }}>
              <span className="reader-shelf-name">{paper.title}</span>
              <span className="reader-shelf-meta">{paper.authors}</span>
            </button>
          </li>
        ))}
      </ul>
      {shelf.more === 0 ? null : <p className="reader-shelf-more">另外 {shelf.more} 篇在「全部論文」裡。</p>}
    </section>
  );
}
