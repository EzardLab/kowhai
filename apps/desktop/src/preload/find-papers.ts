import { ipcRenderer } from "electron";
import {
  findPapersChannels,
  isCandidateList,
  isCandidateOutcome,
  isFindPapersReport,
  type CandidateOutcome,
  type FindPapersReport,
  type FindPapersBridge,
} from "../shared/find-papers";
import { relatedPapersChannel } from "../shared/related-papers";

async function invokeOutcome(channel: string, input: unknown): Promise<CandidateOutcome> {
  const value: unknown = await ipcRenderer.invoke(channel, input);
  if (!isCandidateOutcome(value)) {
    throw new Error("Main returned an unexpected candidate outcome");
  }
  return value;
}

async function invokeReport(channel: string, input: unknown): Promise<FindPapersReport> {
  const value: unknown = await ipcRenderer.invoke(channel, input);
  if (!isFindPapersReport(value)) {
    throw new Error("Main returned an unexpected find-papers report");
  }
  return value;
}

async function invokeBoolean(channel: string): Promise<boolean> {
  const value: unknown = await ipcRenderer.invoke(channel, null);
  if (typeof value !== "boolean") {
    throw new Error(`Main returned an unexpected answer for ${channel}`);
  }
  return value;
}

export const findPapers: FindPapersBridge = {
  start: (topic: string) => invokeReport(findPapersChannels.start, topic),
  cancel: () => invokeBoolean(findPapersChannels.cancel),
  running: () => invokeBoolean(findPapersChannels.running),
  candidates: async () => {
    const value: unknown = await ipcRenderer.invoke(findPapersChannels.candidates, null);
    if (!isCandidateList(value)) {
      throw new Error("Main returned an unexpected candidate list");
    }
    return value;
  },
  confirm: (candidateId: string) => invokeOutcome(findPapersChannels.confirm, candidateId),
  reject: (candidateId: string, reason: string) => invokeOutcome(findPapersChannels.reject, { candidateId, reason }),
  related: (paperId: string) => invokeReport(relatedPapersChannel, paperId),
};
