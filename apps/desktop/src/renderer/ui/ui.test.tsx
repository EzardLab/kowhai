import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnnotationItem } from "./AnnotationItem";
import { Button } from "./Button";
import { CaptureCard } from "./CaptureCard";
import { classes } from "./classes";
import { Icon, iconShapes, isIconName } from "./Icon";
import { IconButton } from "./IconButton";
import { PaperRow } from "./PaperRow";
import { ReaderMark } from "./ReaderMark";
import { ReviewBadge } from "./ReviewBadge";
import { Tag } from "./Tag";
import { TextField } from "./TextField";

describe("classes", () => {
  it("joins names and drops false, undefined and empty strings", () => {
    expect(classes("a", false, undefined, "", "b")).toBe("a b");
  });
});

describe("Button", () => {
  it("is a secondary, medium, non-submitting button by default", () => {
    const html = renderToStaticMarkup(<Button>Open</Button>);
    expect(html).toBe('<button type="button" class="k-button k-button-secondary k-button-md">Open</button>');
  });

  it("takes a variant, a size and extra classes", () => {
    const html = renderToStaticMarkup(
      <Button variant="primary" size="sm" className="extra" disabled>
        確認
      </Button>,
    );
    expect(html).toContain('class="k-button k-button-primary k-button-sm extra"');
    expect(html).toContain("disabled");
  });
});

describe("IconButton", () => {
  it("names the button with its label and hides the drawing from screen readers", () => {
    const html = renderToStaticMarkup(<IconButton icon="trash" label="刪除這個標註" />);
    expect(html).toContain('aria-label="刪除這個標註"');
    expect(html).toContain('type="button"');
    expect(html).toContain('class="k-icon-button k-icon-button-quiet"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("title=");
  });

  it("shows a count badge and passes pressed state through", () => {
    const html = renderToStaticMarkup(<IconButton icon="panelRight" label="顯示標註欄（3 個標註）" badge="3" aria-pressed={false} />);
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('<span class="k-icon-button-badge" aria-hidden="true">3</span>');
  });

  it("puts a shortcut hint in the accessible description", () => {
    const html = renderToStaticMarkup(<IconButton icon="readingMode" label="閱讀模式" hint="⌘⇧F" />);
    expect(html).toContain('aria-description="⌘⇧F"');
  });
});

describe("Icon", () => {
  it("draws every icon on the same 24 unit grid", () => {
    const names = Object.keys(iconShapes).filter(isIconName);
    expect(names).toHaveLength(Object.keys(iconShapes).length);
    for (const name of names) {
      const shape = iconShapes[name];
      const html = renderToStaticMarkup(<Icon name={name} />);
      expect(html).toContain('viewBox="0 0 24 24"');
      expect(html).toContain(`d="${shape.path}"`);
    }
  });
});

describe("TextField", () => {
  it("ties the label and hint to the input", () => {
    const html = renderToStaticMarkup(<TextField label="DOI" hint="例如 10.1000/xyz" />);
    const id = /<input[^>]* id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeDefined();
    expect(html).toContain(`for="${id ?? ""}"`);
    expect(html).toContain(`aria-describedby="${id ?? ""}-message"`);
    expect(html).toContain('aria-invalid="false"');
    expect(html).toContain('class="k-field-hint"');
  });

  it("shows the error in place of the hint and marks the input invalid", () => {
    const html = renderToStaticMarkup(<TextField label="DOI" hint="hint" error="找不到這個 DOI" />);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('class="k-field-error"');
    expect(html).toContain("找不到這個 DOI");
    expect(html).not.toContain("hint</p>");
    expect(html).toContain("k-field-invalid");
  });

  it("has no description without a hint or error", () => {
    expect(renderToStaticMarkup(<TextField label="Title" />)).not.toContain("aria-describedby");
  });
});

describe("Tag and ReviewBadge", () => {
  it("colours a tag by tone", () => {
    expect(renderToStaticMarkup(<Tag>核能</Tag>)).toBe('<span class="k-tag k-tag-neutral">核能</span>');
    expect(renderToStaticMarkup(<Tag tone="agent">AI</Tag>)).toContain("k-tag-agent");
  });

  it("marks the review state", () => {
    const html = renderToStaticMarkup(<ReviewBadge state="pending">待確認</ReviewBadge>);
    expect(html).toBe('<span class="k-review-badge k-review-badge-pending" data-state="pending">待確認</span>');
  });
});

describe("ReaderMark", () => {
  it("hides the dot from screen readers and shows the label", () => {
    const html = renderToStaticMarkup(<ReaderMark reader="agent" label="Claude" />);
    expect(html).toContain("k-reader-mark-agent");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("Claude");
  });
});

describe("PaperRow", () => {
  const paper = {
    title: "Digital twins for nuclear reactors",
    authors: "Lee, Kim",
    personCount: 4,
    agentCount: 9,
  };

  it("shows title, authors, source and both counts", () => {
    const html = renderToStaticMarkup(<PaperRow {...paper} venue="Nucl. Eng. Des." year={2024} tags={["review"]} />);
    expect(html).toContain("Digital twins for nuclear reactors");
    expect(html).toContain("Lee, Kim · Nucl. Eng. Des. · 2024");
    expect(html).toContain("k-reader-mark-person");
    expect(html).toContain(">4<");
    expect(html).toContain(">9<");
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain("k-paper-row-pending");
  });

  it("shows pending agent work with a custom label and marks selection", () => {
    const html = renderToStaticMarkup(<PaperRow {...paper} pendingCount={3} pendingLabel={(count) => `${count} 筆待確認`} selected />);
    expect(html).toContain("3 筆待確認");
    expect(html).toContain("k-paper-row-selected");
    expect(html).toContain('aria-pressed="true"');
  });
});

describe("AnnotationItem", () => {
  it("draws a person's highlight in its colour", () => {
    const html = renderToStaticMarkup(
      <AnnotationItem color="anno-gold" reader="person" author="Ezard" page="p. 3" quote="Coupled CFD" note="看這段" />,
    );
    expect(html).toContain("k-highlight-anno-gold");
    expect(html).toContain('data-reader="person"');
    expect(html).toContain("看這段");
    expect(html).not.toContain("k-annotation-pending");
  });

  it("marks agent annotations that wait for a person", () => {
    const html = renderToStaticMarkup(
      <AnnotationItem
        color="anno-blue"
        reader="agent"
        author="Claude"
        page="p. 5"
        quote="ROM"
        pending
        status={<ReviewBadge state="pending">待確認</ReviewBadge>}
      />,
    );
    expect(html).toContain("k-annotation-agent");
    expect(html).toContain("k-annotation-pending");
    expect(html).toContain("待確認");
  });
});

describe("CaptureCard", () => {
  it("shows the field, value, state, source and actions", () => {
    const html = renderToStaticMarkup(
      <CaptureCard
        field="Method"
        value="Reduced-order model"
        state="pending"
        stateLabel="待確認"
        source={{ quote: "we train a POD model", where: "p. 4" }}
        actions={<Button size="sm">確認</Button>}
      />,
    );
    expect(html).toContain('aria-label="Method"');
    expect(html).toContain('data-state="pending"');
    expect(html).toContain("k-capture-pending");
    expect(html).toContain("we train a POD model");
    expect(html).toContain("k-capture-actions");
  });

  it("leaves out the source and actions when not given", () => {
    const html = renderToStaticMarkup(<CaptureCard field="Year" value="2024" state="confirmed" stateLabel="已確認" />);
    expect(html).not.toContain("k-capture-source");
    expect(html).not.toContain("k-capture-actions");
  });
});
