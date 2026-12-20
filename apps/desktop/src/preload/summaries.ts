import { ipcRenderer } from "electron";
import { isRunningPaper } from "../shared/claims";
import { isReviewOutcome, type ReviewOutcome } from "../shared/review";
import { isSummaryReport, isWaitingSummaries, summaryChannels, type SummariesBridge } from "../shared/summaries";

async function invoke<T>(channel: string, input: unknown, accepts: (value: unknown) => value is T): Promise<T> {
  const value: unknown = await ipcRenderer.invoke(channel, input);
  if (!accepts(value)) {
    throw new Error(`Main returned an unexpected answer for ${channel}`);
  }
  return value;
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function outcome(channel: string, input: unknown): Promise<ReviewOutcome> {
  return invoke(channel, input, isReviewOutcome);
}

export const summaries: SummariesBridge = {
  write: (paperId) => invoke(summaryChannels.write, paperId, isSummaryReport),
  cancel: () => invoke(summaryChannels.cancel, null, isBoolean),
  running: () => invoke(summaryChannels.running, null, isRunningPaper),
  waiting: () => invoke(summaryChannels.waiting, null, isWaitingSummaries),
  confirm: (summaryId, text) => outcome(summaryChannels.confirm, text === undefined ? { summaryId } : { summaryId, text }),
  reject: (summaryId, reason) => outcome(summaryChannels.reject, { summaryId, reason }),
};
