import { ipcRenderer } from "electron";
import { isLibrarySearchResults, isPdfTextSearchResults, searchChannels, type SearchBridge } from "../shared/search";

export const search: SearchBridge = {
  library: async (query: string) => {
    const value: unknown = await ipcRenderer.invoke(searchChannels.library, query);
    if (!isLibrarySearchResults(value)) {
      throw new Error("Main returned unexpected search results");
    }
    return value;
  },
  pdfText: async (query: string) => {
    const value: unknown = await ipcRenderer.invoke(searchChannels.pdfText, query);
    if (!isPdfTextSearchResults(value)) {
      throw new Error("Main returned unexpected PDF text search results");
    }
    return value;
  },
};
