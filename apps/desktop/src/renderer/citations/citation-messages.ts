import type { CitationStyle, CopyOutcome, NoteExportOutcome } from "../../shared/citations";
import type { PassingMessage } from "../hooks/use-passing-message";
import type { PopupMenuItem } from "../library/PopupMenu";

export type CopiedThing = CitationStyle | "quote";

const copiedText: Readonly<Record<CopiedThing, string>> = {
  apa: "已複製 APA 引用",
  bibtex: "已複製 BibTeX",
  quote: "已複製引文和出處",
};

export function copyMessage(what: CopiedThing, outcome: CopyOutcome): PassingMessage {
  return outcome.ok ? { text: copiedText[what], failed: false } : { text: `沒有複製：${outcome.message}`, failed: true };
}

export function failureMessage(error: unknown): PassingMessage {
  return { text: `沒有完成：${error instanceof Error ? error.message : String(error)}`, failed: true };
}

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function exportMessage(outcome: NoteExportOutcome): PassingMessage | null {
  switch (outcome.state) {
    case "saved":
      return { text: `已把筆記存成 ${fileName(outcome.path)}`, failed: false };
    case "cancelled":
      return null;
    case "failed":
      return { text: `沒有匯出：${outcome.message}`, failed: true };
  }
}

export function citationMenuItems(copy: (style: CitationStyle) => void): readonly PopupMenuItem[] {
  return [
    {
      id: "copy-apa",
      label: "複製 APA 引用",
      section: "引用",
      onSelect: () => {
        copy("apa");
      },
    },
    {
      id: "copy-bibtex",
      label: "複製 BibTeX",
      section: "引用",
      onSelect: () => {
        copy("bibtex");
      },
    },
  ];
}

export function copyCitation(paperId: string, style: CitationStyle, show: (message: PassingMessage | null) => void): void {
  show(null);
  window.kowhai.citations.copyCitation(paperId, style).then(
    (outcome) => {
      show(copyMessage(style, outcome));
    },
    (error: unknown) => {
      show(failureMessage(error));
    },
  );
}
