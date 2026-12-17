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

  it("keeps marks readable when they end in a space or touch punctuation, as in Chinese notes", () => {
    const fragment = note([
      {
        name: "paragraph",
        children: [
          { name: "#text", text: "粗體後面有空格 ", marks: { bold: {} } },
          { name: "#text", text: "接著" },
          { name: "#text", text: "「引號」", marks: { bold: {} } },
          { name: "#text", text: "後面" },
          { name: "#text", text: " ", marks: { italic: {} } },
          { name: "#text", text: "a<b", marks: { strike: {} } },
        ],
      },
    ]);
    expect(noteToMarkdown(fragment)).toBe("**粗體後面有空格** 接著<strong>「引號」</strong>後面 ~~a\\<b~~\n");
  });

  it("does not let a paragraph's first characters turn it into a heading, list, quote or code", () => {
    const fragment = note([
      { name: "paragraph", text: "# not a heading" },
      { name: "paragraph", text: "- not a list" },
      { name: "paragraph", text: "1. not numbered" },
      { name: "paragraph", text: "> not a quote" },
      { name: "paragraph", text: "    not code" },
      { name: "paragraph", text: "===" },
      { name: "paragraph", text: "- - -" },
    ]);
    expect(noteToMarkdown(fragment)).toBe(
      ["\\# not a heading", "\\- not a list", "1\\. not numbered", "\\> not a quote", "not code", "\\===", "\\- - -"].join("\n\n") + "\n",
    );
  });

  it("fences code that holds backticks with a longer fence", () => {
    const fragment = note([{ name: "codeBlock", attrs: { language: "md" }, text: "```js\nx\n```" }]);
    expect(noteToMarkdown(fragment)).toBe("````md\n```js\nx\n```\n````\n");
  });
});
