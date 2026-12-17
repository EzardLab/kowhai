import { mergeAttributes, Node } from "@tiptap/core";
import { pageLabel } from "./notes-model";

function pageFrom(element: HTMLElement): number | null {
  const raw = element.getAttribute("data-page");
  return raw !== null && /^\d+$/.test(raw) ? Number(raw) : null;
}

export const AnnotationQuote = Node.create({
  name: "annotationQuote",
  group: "block",
  content: "inline*",
  defining: true,
  priority: 110,

  addAttributes() {
    return {
      annotationId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-annotation-id"),
        renderHTML: (attributes) => {
          const id: unknown = attributes["annotationId"];
          return typeof id === "string" ? { "data-annotation-id": id } : {};
        },
      },
      page: {
        default: null,
        parseHTML: pageFrom,
        renderHTML: (attributes) => {
          const page: unknown = attributes["page"];
          return typeof page === "number" ? { "data-page": String(page), "data-page-label": pageLabel(page) } : {};
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: "blockquote[data-annotation-id]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["blockquote", mergeAttributes(HTMLAttributes, { class: "note-quote", "data-testid": "note-quote" }), 0];
  },
});
