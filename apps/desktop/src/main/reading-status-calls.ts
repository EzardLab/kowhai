import { setReadingStatus, startReading, type ReadingStatus, type Result } from "@kowhai/core";
import { parseReadingStatusAction, readingStatusChannel, type ReadingStatusAction, type ReadingStatusOutcome } from "../shared/reading-status-api";
import type { LibraryCall } from "./library-calls";
import type { LibraryHost } from "./library-host";

function run(host: LibraryHost, action: ReadingStatusAction): Result<ReadingStatus> {
  const by = host.owner().id;
  return action.kind === "start" ? startReading(host.library, by, action.paperId) : setReadingStatus(host.library, by, action.paperId, action.status);
}

export function changeReadingStatus(host: LibraryHost, action: ReadingStatusAction): ReadingStatusOutcome {
  const result = run(host, action);
  if (result.ok) {
    return { ok: true, status: result.value };
  }
  return { ok: false, message: result.error === "paper-not-found" ? "找不到這篇論文，可能已經在另一台電腦刪掉了" : "沒辦法改這篇論文的閱讀狀態" };
}

export const readingStatusCall: LibraryCall<ReadingStatusAction, ReadingStatusOutcome> = {
  channel: readingStatusChannel,
  parse: parseReadingStatusAction,
  run: changeReadingStatus,
};
