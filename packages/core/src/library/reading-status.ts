import { requireMember } from "./members";
import { requirePaper } from "./papers";
import { readingStatusSchema } from "./schemas";
import { check, entry, fail, ok, transact, type Library } from "./store";
import type { ReadingStatus, Result } from "./types";

function statusKey(memberId: string): string {
  return `reading:${memberId}`;
}

export function getReadingStatus(library: Library, memberId: string, paperId: string): ReadingStatus {
  const parsed = readingStatusSchema.safeParse(entry(library, "papers", paperId)?.get(statusKey(memberId)));
  return parsed.success ? parsed.data : "unread";
}

export function setReadingStatus(library: Library, by: string, paperId: string, status: ReadingStatus): Result<ReadingStatus> {
  const member = requireMember(library, by);
  if (!member.ok) {
    return member;
  }
  const paper = requirePaper(library, paperId);
  if (!paper.ok) {
    return paper;
  }
  const checked = check(readingStatusSchema, status);
  if (!checked.ok) {
    return checked;
  }
  const target = entry(library, "papers", paperId);
  if (target === undefined) {
    return fail("paper-not-found", `No paper ${paperId}`);
  }
  if (getReadingStatus(library, by, paperId) !== checked.value) {
    transact(library, () => {
      if (checked.value === "unread") {
        target.delete(statusKey(by));
      } else {
        target.set(statusKey(by), checked.value);
      }
    });
  }
  return ok(checked.value);
}

export function startReading(library: Library, by: string, paperId: string): Result<ReadingStatus> {
  const current = getReadingStatus(library, by, paperId);
  return setReadingStatus(library, by, paperId, current === "unread" ? "reading" : current);
}
