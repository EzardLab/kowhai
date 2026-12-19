import { agentJobChannels, type JobStart } from "../shared/agent-jobs";
import { parsePaperId } from "../shared/claims";
import { parseTopic } from "../shared/find-papers";
import type { ClaimsService } from "./claims-calls";
import type { FindPapersService } from "./find-papers-calls";
import type { LibraryCall } from "./library-calls";

type JobReport = { readonly ok: true } | { readonly ok: false; readonly message: string };

export function startJobInBackground(run: (onJobStarted: (jobId: string) => void) => Promise<JobReport>): Promise<JobStart> {
  return new Promise((resolve) => {
    run((taskId) => {
      resolve({ ok: true, taskId });
    }).then(
      (report) => {
        resolve({ ok: false, message: report.ok ? "The job ended without a task" : report.message });
      },
      (error: unknown) => {
        resolve({ ok: false, message: error instanceof Error ? error.message : String(error) });
      },
    );
  });
}

export function findPapersJobCall(service: Pick<FindPapersService, "start">): LibraryCall<string, JobStart> {
  return {
    channel: agentJobChannels.findPapers,
    parse: parseTopic,
    run: (_host, topic) => startJobInBackground((onJobStarted) => service.start(topic, onJobStarted)),
  };
}

export function extractClaimsJobCall(service: Pick<ClaimsService, "extract">): LibraryCall<string, JobStart> {
  return {
    channel: agentJobChannels.extractClaims,
    parse: parsePaperId,
    run: (_host, paperId) => startJobInBackground((onJobStarted) => service.extract(paperId, onJobStarted)),
  };
}
