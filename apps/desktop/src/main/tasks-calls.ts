import { getPaper, listClaims, listCollectionSuggestions, listComparisonCells, listJobs, listPaperCandidates, listRemovalSuggestions, listSummaries, type Job, type Library } from "@kowhai/core";
import { parseTaskId, tasksChannel, tasksStopAllChannel, tasksStopChannel, type TaskRecord, type TaskState } from "../shared/tasks";
import type { ActiveJob, JobScheduler } from "./job-scheduler";
import type { LibraryCall } from "./library-calls";

export type JobQueue = Pick<JobScheduler, "active" | "runningJobs">;

interface Output {
  readonly jobId: string;
  readonly state: string;
}

interface OutputCount {
  readonly proposed: number;
  readonly waiting: number;
}

const problems: ReadonlyMap<string, string> = new Map([
  ["not-installed", "找不到 Claude Code。請先安裝並登入 Claude Code。"],
  ["bad-cwd", "無法啟動 Claude Code。"],
  ["spawn-failed", "無法啟動 Claude Code。"],
  ["timeout", "超過時間沒有完成，已停止。"],
  ["exited", "Claude Code 意外結束。"],
  ["bad-output", "AI 的回覆格式不對，沒有存任何結果。"],
  ["bad-claims", "AI 的回覆格式不對，沒有存任何結果。"],
  ["bad-papers", "AI 的回覆格式不對，沒有存任何結果。"],
  ["bad-summary", "AI 的回覆格式不對，沒有存任何結果。"],
  ["no-support", "AI 寫的句子在原文裡都找不到出處，沒有存摘要。"],
  ["no-pages", "這份 PDF 讀不到文字，可能是掃描檔。"],
  ["no-text", "這份 PDF 讀不到文字，可能是掃描檔。"],
]);

const claudeError = "claude-error: ";

export function taskProblem(summary: string | undefined): string {
  if (summary === undefined || summary === "") {
    return "沒有留下失敗的原因。";
  }
  if (summary.startsWith(claudeError)) {
    return `Claude Code 回報錯誤：${summary.slice(claudeError.length)}`;
  }
  return problems.get(summary.split(":", 1)[0] ?? "") ?? summary;
}

function stateOf(job: Job, running: ReadonlySet<string>): TaskState {
  if (job.finishedAt !== undefined) {
    return job.outcome ?? "unfinished";
  }
  return running.has(job.id) ? "running" : "unfinished";
}

function onlyPaperId({ paperIds }: Job): string | undefined {
  return paperIds.length === 1 ? paperIds[0] : undefined;
}

function subjectOf(library: Library, job: Job): string {
  if (job.topic !== undefined) {
    return job.topic;
  }
  const [only, ...others] = job.paperIds;
  if (only === undefined) {
    return "";
  }
  if (others.length > 0) {
    return `${String(job.paperIds.length)} 篇論文`;
  }
  const title = getPaper(library, only)?.csl.title.trim();
  return title === undefined ? "已不在書庫的論文" : title === "" ? "未命名論文" : title;
}

function countOutputs(library: Library): ReadonlyMap<string, OutputCount> {
  const outputs: readonly Output[] = [...listClaims(library), ...listPaperCandidates(library), ...listCollectionSuggestions(library), ...listRemovalSuggestions(library), ...listSummaries(library), ...listComparisonCells(library)];
  const counts = new Map<string, OutputCount>();
  for (const { jobId, state } of outputs) {
    const { proposed, waiting } = counts.get(jobId) ?? { proposed: 0, waiting: 0 };
    counts.set(jobId, { proposed: proposed + 1, waiting: waiting + (state === "pending" ? 1 : 0) });
  }
  return counts;
}

function notInLibraryYet(job: ActiveJob): TaskRecord {
  return {
    id: job.id,
    kind: job.kind,
    state: job.state,
    subject: job.subject,
    ...(job.paperId === undefined ? {} : { paperId: job.paperId }),
    startedAt: job.queuedAt,
    proposed: 0,
    waiting: 0,
    ...(job.place === undefined ? {} : { place: job.place }),
  };
}

export function listTasks(library: Library, queue: JobQueue): readonly TaskRecord[] {
  const running = new Set(queue.runningJobs);
  const counts = countOutputs(library);
  const waiting = queue.active.filter((job) => job.jobId === undefined).map(notInLibraryYet);
  const jobs = listJobs(library)
    .reverse()
    .map((job): TaskRecord => {
      const state = stateOf(job, running);
      const paperId = onlyPaperId(job);
      return {
        id: job.id,
        kind: job.kind,
        state,
        subject: subjectOf(library, job),
        ...(paperId === undefined ? {} : { paperId }),
        startedAt: job.startedAt,
        ...(job.finishedAt === undefined ? {} : { finishedAt: job.finishedAt }),
        ...(counts.get(job.id) ?? { proposed: 0, waiting: 0 }),
        ...(state === "failed" ? { problem: taskProblem(job.summary) } : {}),
      };
    });
  return [...waiting, ...jobs];
}

export function tasksCall(queue: JobQueue): LibraryCall<true, readonly TaskRecord[]> {
  return { channel: tasksChannel, parse: () => true, run: (host) => listTasks(host.library, queue) };
}

export function tasksStopAllCall(scheduler: Pick<JobScheduler, "stopAll">): LibraryCall<true, number> {
  return { channel: tasksStopAllChannel, parse: () => true, run: () => scheduler.stopAll() };
}

export function tasksStopCall(scheduler: Pick<JobScheduler, "cancel">): LibraryCall<string, boolean> {
  return { channel: tasksStopChannel, parse: parseTaskId, run: (_host, id) => scheduler.cancel(id) };
}
