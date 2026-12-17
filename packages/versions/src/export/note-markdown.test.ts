import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { writeNote } from "../testing/library";
import { noteToMarkdown } from "./note-markdown";

function note(blocks: Parameters<typeof writeNote>[1]): Y.XmlFragment {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment("note:p1");
  writeNote(fragment, blocks);
  return fragment;
}

describe("note to Markdown", () => {
  it("is empty for an empty note", () => {
    expect(noteToMarkdown(note([]))).toBe("");
  });

  it("writes headings, paragraphs with marks, lists, quotes and code", () => {
    const fragment = note([
      { name: "heading", attrs: { level: 2 }, text: "Method" },
      {
        name: "paragraph",
        children: [
          { name: "#text", text: "The " },
          { name: "#text", text: "twin", marks: { bold: {} } },
          { name: "#text", text: " tracks *the* core, see " },
          { name: "#text", text: "paper", marks: { link: { href: "https://example.org/a b" } } },
        ],
      },
      {
        name: "bulletList",
        children: [
          { name: "listItem", children: [{ name: "paragraph", text: "first" }] },
          {
            name: "listItem",
            children: [
              { name: "paragraph", text: "second" },
              { name: "orderedList", children: [{ name: "listItem", children: [{ name: "paragraph", text: "nested" }] }] },
            ],
          },
        ],
      },
      { name: "blockquote", children: [{ name: "paragraph", text: "quoted" }] },
      { name: "codeBlock", attrs: { language: "python" }, text: "x = a*b" },
      { name: "horizontalRule" },
      { name: "annotationCitation", text: "cited text" },
    ]);
    expect(noteToMarkdown(fragment)).toBe(
      [
        "## Method",
        "",
        "The **twin** tracks \\*the\\* core, see [paper](https://example.org/a%20b)",
        "",
        "- first",
        "- second",
        "",
        "  1. nested",
        "",
        "> quoted",
        "",
        "```python",
        "x = a*b",
        "```",
        "",
        "---",
        "",
        "cited text",
        "",
      ].join("\n"),
    );
  });
});
