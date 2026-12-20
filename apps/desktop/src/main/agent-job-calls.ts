import { agentJobChannels, type JobStart } from "../shared/agent-jobs";
import { parsePaperId } from "../shared/claims";
import { parseTopic } from "../shared/find-papers";
import type { ClaimsService } from "./claims-calls";
import type { FindPapersService } from "./find-papers-calls";
import type { JobScheduler, ScheduledJob } from "./job-scheduler";
import type { LibraryCall } from "./library-calls";

type JobReport = { readonly ok: true } | { readonly ok: false; readonly message: string };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function jobStart(scheduler: Pick<JobScheduler, "place">, job: ScheduledJob<JobReport> | JobReport): Promise<JobStart> {
  if ("ok" in job) {
    return job.ok ? { ok: false, message: "The job ended without a task" } : { ok: false, message: job.message };
  }
  const place = scheduler.place(job.id);
  if (place !== undefined) {
    return { ok: true, taskId: job.id, place };
  }
  const taskId = await job.started;
  if (taskId !== undefined) {
    return { ok: true, taskId };
  }
  try {
    const report = await job.result;
    return { ok: false, message: report.ok ? "The job ended without a task" : report.message };
  } catch (error) {
    return { ok: false, message: messageOf(error) };
  }
}

export function findPapersJobCall(service: Pick<FindPapersService, "submit" | "scheduler">): LibraryCall<string, JobStart> {
  return {
    channel: agentJobChannels.findPapers,
    parse: parseTopic,
    run: (_host, topic) => jobStart(service.scheduler, service.submit(topic)),
  };
}

export function extractClaimsJobCall(service: Pick<ClaimsService, "submit" | "scheduler">): LibraryCall<string, JobStart> {
  return {
    channel: agentJobChannels.extractClaims,
    parse: parsePaperId,
    run: (_host, paperId) => jobStart(service.scheduler, service.submit(paperId)),
  };
}
