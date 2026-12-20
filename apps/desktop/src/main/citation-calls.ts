import { getPaper, type Library, type Member } from "@kowhai/core";
import { citationChannels, parseCopyCitation, parseItemId, type CopyOutcome, type NoteExportOutcome } from "../shared/citations";
import { noteFileName, paperCitation, paperNoteMarkdown, quoteCitation } from "./citations";
import type { IpcHandle } from "./library-calls";

export interface CitationsHost {
  readonly library: Library;
  readonly owner: () => Member;
}

export interface CitationDeps {
  readonly writeClipboard: (text: string) => Promise<void>;
  readonly chooseNoteFile: (suggestedName: string) => Promise<string | undefined>;
  readonly writeText: (path: string, text: string) => Promise<void>;
}

async function copied(outcome: CopyOutcome, deps: CitationDeps): Promise<CopyOutcome> {
  if (outcome.ok) {
    await deps.writeClipboard(outcome.text);
  }
  return outcome;
}

async function exportNote(host: CitationsHost, deps: CitationDeps, paperId: string): Promise<NoteExportOutcome> {
  const paper = getPaper(host.library, paperId);
  const markdown = paperNoteMarkdown(host.library, paperId, host.owner().id);
  if (paper === undefined || markdown === undefined) {
    return { state: "failed", message: "書庫裡找不到這篇論文" };
  }
  const path = await deps.chooseNoteFile(noteFileName(paper));
  if (path === undefined) {
    return { state: "cancelled" };
  }
  try {
    await deps.writeText(path, markdown);
    return { state: "saved", path };
  } catch (error) {
    return { state: "failed", message: error instanceof Error ? error.message : "寫不進這個檔案" };
  }
}

function required<T>(channel: string, value: T | undefined): T {
  if (value === undefined) {
    throw new TypeError(`Unexpected input for ${channel}`);
  }
  return value;
}

export function serveCitations(ipc: IpcHandle, host: CitationsHost, deps: CitationDeps): void {
  ipc.handle(citationChannels.copyCitation, (_event, input) =>
    copied(paperCitation(host.library, required(citationChannels.copyCitation, parseCopyCitation(input))), deps),
  );
  ipc.handle(citationChannels.copyQuote, (_event, input) => copied(quoteCitation(host.library, required(citationChannels.copyQuote, parseItemId(input))), deps));
  ipc.handle(citationChannels.exportNote, (_event, input) => exportNote(host, deps, required(citationChannels.exportNote, parseItemId(input))));
}
