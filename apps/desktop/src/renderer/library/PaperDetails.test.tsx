import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkedDetails } from "./PaperDetails";
import type { LibraryPaper } from "./papers";

const paper: LibraryPaper = { id: "p1", title: "Wind and gas", authors: "Lee", hasPdf: false, tags: [], personCount: 0, agentCount: 0, pendingCount: 0 };

describe("MarkedDetails", () => {
  it("says why the details cannot be edited when they failed to load", () => {
    const html = renderToStaticMarkup(<MarkedDetails paper={paper} view={null} error="Error: Main returned unexpected paper details" onEdit={() => undefined} />);
    expect(html).toContain('data-testid="paper-details-load-error"');
    expect(html).toContain("Main returned unexpected paper details");
  });

  it("shows no error while the details load", () => {
    const html = renderToStaticMarkup(<MarkedDetails paper={paper} view={null} error={null} onEdit={() => undefined} />);
    expect(html).not.toContain("paper-details-load-error");
  });
});
