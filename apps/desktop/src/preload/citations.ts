import { ipcRenderer } from "electron";
import { citationChannels, isCopyOutcome, isNoteExportOutcome, type CitationsBridge, type CopyOutcome } from "../shared/citations";

async function invokeCopy(channel: string, input: unknown): Promise<CopyOutcome> {
  const value: unknown = await ipcRenderer.invoke(channel, input);
  if (!isCopyOutcome(value)) {
    throw new Error(`Main returned an unexpected answer for ${channel}`);
  }
  return value;
}

export const citations: CitationsBridge = {
  copyCitation: (paperId, style) => invokeCopy(citationChannels.copyCitation, { paperId, style }),
  copyQuote: (annotationId) => invokeCopy(citationChannels.copyQuote, annotationId),
  exportNote: async (paperId) => {
    const value: unknown = await ipcRenderer.invoke(citationChannels.exportNote, paperId);
    if (!isNoteExportOutcome(value)) {
      throw new Error(`Main returned an unexpected answer for ${citationChannels.exportNote}`);
    }
    return value;
  },
};
