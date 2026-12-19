import type { Editor, JSONContent } from "@tiptap/core";

export function addQuote(editor: Editor, quote: JSONContent): void {
  const { doc } = editor.state;
  const { lastChild } = doc;
  const to = doc.content.size;
  const endsBlank = lastChild !== null && lastChild.type.name === "paragraph" && lastChild.content.size === 0;
  editor
    .chain()
    .insertContentAt({ from: endsBlank ? to - lastChild.nodeSize : to, to }, [quote, { type: "paragraph" }])
    .focus("end")
    .run();
}
