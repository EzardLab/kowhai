import { requireMember } from "./members";
import { requirePaper } from "./papers";
import { jobSchema } from "./schemas";
import { byTimeThenId, check, entry, fail, insertEntry, ok, parsedList, readAll, readEntry, setFields, transact, type Library } from "./store";
import type { Job, Result } from "./types";

export interface NewJob {
  readonly kind: Job["kind"];
  readonly paperIds: readonly string[];
  readonly topic?: string;
}

export interface JobEnd {
  readonly outcome: NonNullable<Job["outcome"]>;
  readonly model?: string;
  readonly claudeVersion?: string;
  readonly sessionId?: string;
  readonly summary?: string;
}

const endSchema = jobSchema.pick({ outcome: true, model: true, claudeVersion: true, sessionId: true, summary: true }).required({ outcome: true });

export function startJob(library: Library, by: string, input: NewJob): Result<Job> {
  const member = requireMember(library, by);
  if (!member.ok) {
    return member;
  }
  for (const paperId of input.paperIds) {
    const paper = requirePaper(library, paperId);
    if (!paper.ok) {
      return paper;
    }
  }
  const checked = check(jobSchema, { ...input, paperIds: [...input.paperIds], id: library.newId(), requestedBy: by, startedAt: library.now() });
  if (!checked.ok) {
    return checked;
  }
  const job = checked.value;
  transact(library, () => {
    insertEntry(library, "jobs", job.id, job);
  });
  return ok(job);
}

export function finishJob(library: Library, id: string, end: JobEnd): Result<Job> {
  const target = entry(library, "jobs", id);
  const current = getJob(library, id);
  if (target === undefined || current === undefined) {
    return fail("job-not-found", `No job ${id}`);
  }
  if (current.finishedAt !== undefined) {
    return fail("job-finished", `Job ${id} already finished`);
  }
  const checked = check(endSchema, end);
  if (!checked.ok) {
    return checked;
  }
  transact(library, () => {
    setFields(target, { ...checked.value, finishedAt: library.now() });
  });
  return requireJob(library, id);
}

export function getJob(library: Library, id: string): Job | undefined {
  const parsed = jobSchema.safeParse(readEntry(library, "jobs", id));
  return parsed.success ? parsed.data : undefined;
}

export function listJobs(library: Library): Job[] {
  return parsedList(jobSchema, readAll(library, "jobs")).sort(byTimeThenId((job) => job.startedAt));
}

export function requireJob(library: Library, id: string): Result<Job> {
  const job = getJob(library, id);
  return job === undefined ? fail("job-not-found", `No job ${id}`) : ok(job);
}
