import { ipcRenderer } from "electron";
import { claimsChannels, isExtractClaimsReport, isRunningPaper, type ClaimsBridge } from "../shared/claims";

export const claims: ClaimsBridge = {
  extract: async (paperId: string) => {
    const value: unknown = await ipcRenderer.invoke(claimsChannels.extract, paperId);
    if (!isExtractClaimsReport(value)) {
      throw new Error("Main returned an unexpected claims report");
    }
    return value;
  },
  cancel: async () => {
    const value: unknown = await ipcRenderer.invoke(claimsChannels.cancel, null);
    if (typeof value !== "boolean") {
      throw new Error(`Main returned an unexpected answer for ${claimsChannels.cancel}`);
    }
    return value;
  },
  running: async () => {
    const value: unknown = await ipcRenderer.invoke(claimsChannels.running, null);
    if (!isRunningPaper(value)) {
      throw new Error(`Main returned an unexpected answer for ${claimsChannels.running}`);
    }
    return value;
  },
};
