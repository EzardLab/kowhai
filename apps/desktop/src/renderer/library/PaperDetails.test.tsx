import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkedDetails } from "./PaperDetails";
import type { LibraryPaper } from "./papers";

const paper: LibraryPaper = { id: "p1", title: "Wind and gas", authors: "Lee", hasPdf: false, tags: [], personCount: 0, agentCount: 0, pendingCount: 0 };

describe("MarkedDetails", () => {
  it("says why the details cannot be edited when they failed to load", () => {
    const html = renderToStaticMarkup(<MarkedDetails paper={paper} view={null} missing={false} error="Error: Main returned unexpected paper details" onEdit={() => undefined} />);
    expect(html).toContain('data-testid="paper-details-load-error"');
    expect(html).toContain("Main returned unexpected paper details");
  });

  it("marks a detail someone cleared, since it no longer shows anywhere else", () => {
    const view = {
      values: { title: "Wind and gas", authors: [{ family: "Lee" }], year: 2024, venue: null, doi: null, abstract: null },
      edits: { doi: { by: "Ezard", at: "2026-12-20T00:00:00.000Z" } },
    };
    const html = renderToStaticMarkup(<MarkedDetails paper={paper} view={view} missing={false} error={null} onEdit={() => undefined} />);
    expect(html).toContain('data-testid="paper-detail-cleared"');
    expect(html).toContain("DOI已清空");
    expect(html).toContain('data-detail="doi"');
    expect(html).not.toContain("期刊或會議已清空");
  });

  it("says the paper is gone when main finds no details for it", () => {
    const html = renderToStaticMarkup(<MarkedDetails paper={paper} view={null} missing error={null} onEdit={() => undefined} />);
    expect(html).toContain('data-testid="paper-details-missing"');
    expect(html).toContain("找不到這篇論文");
  });

  it("shows no reason while the details load", () => {
    const html = renderToStaticMarkup(<MarkedDetails paper={paper} view={null} missing={false} error={null} onEdit={() => undefined} />);
    expect(html).not.toContain("paper-details-load-error");
    expect(html).not.toContain("paper-details-missing");
  });
});
