import { mergeAttributes, Node } from "@tiptap/core";
import { pageLabel } from "./notes-model";

function pageFrom(element: HTMLElement): number | null {
  const raw = element.getAttribute("data-page");
  return raw !== null && /^\d+$/.test(raw) ? Number(raw) : null;
}

export const ClaimQuote = Node.create({
  name: "claimQuote",
  group: "block",
  content: "inline*",
  defining: true,
  priority: 110,

  addAttributes() {
    return {
      claimId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-claim-id"),
        renderHTML: (attributes) => {
          const id: unknown = attributes["claimId"];
          return typeof id === "string" ? { "data-claim-id": id } : {};
        },
      },
      page: {
        default: null,
        parseHTML: pageFrom,
        renderHTML: (attributes) => {
          const page: unknown = attributes["page"];
          return typeof page === "number" ? { "data-page": String(page), "data-page-label": `AI 論點 · ${pageLabel(page)}` } : {};
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: "blockquote[data-claim-id]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["blockquote", mergeAttributes(HTMLAttributes, { class: "note-quote note-quote-claim", "data-testid": "note-claim-quote" }), 0];
  },
});
