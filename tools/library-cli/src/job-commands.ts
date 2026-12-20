import { readComparisons, readJobStartReply, readLibrary, readTasks, type CliComparison, type CliTask } from "./boundaries/app-messages.ts";
import { findPaperId, type CallApp } from "./change-folders.ts";
import type { CommandResult } from "./library-commands.ts";
import { oneLine } from "./read-library.ts";

export type JobCommand =
  | { readonly kind: "find-papers"; readonly topic: string }
  | { readonly kind: "extract-claims" | "summarize"; readonly paper: string }
  | { readonly kind: "compare-fill"; readonly table: string; readonly paper?: string }
  | { readonly kind: "tasks" };

export type JobArgs = { readonly ok: true; readonly command: JobCommand } | { readonly ok: false; readonly message: string };

const names: readonly string[] = ["find-papers", "extract-claims", "summarize", "compare-fill", "tasks"];
const shortestIdStart = 4;
const maxTopic = 500;
const shownTasks = 15;

const stateNames: ReadonlyMap<string, string> = new Map([
  ["queued", "waiting for a free slot"],
  ["succeeded", "finished"],
  ["cancelled", "stopped"],
  ["unfinished", "never finished (Kowhai closed, or another computer runs it)"],
]);

export function isJobCommand(word: string | undefined): boolean {
  return word !== undefined && names.includes(word);
}

export function jobUsage(program: string): string {
  return [
    "Start a job that Kowhai runs for a few minutes. It shows under 任務, and what it finds waits for the person:",
    `       ${program} find-papers "<topic>"      search the web for papers on a topic`,
    `       ${program} extract-claims <paper>     list the main claims of a paper that has a PDF`,
    `       ${program} summarize <paper>          write a three-sentence summary of a paper that has a PDF`,
    `       ${program} compare-fill <table> [paper]  answer the empty cells of a comparison table, or of one paper's row`,
    `       ${program} tasks                      the latest jobs and how they ended`,
  ].join("\n");
}

export function parseJobArgs(args: readonly string[]): JobArgs {
  const [kind = "", ...rest] = args;
  const option = rest.find((word) => word.startsWith("--"));
  if (option !== undefined) {
    return { ok: false, message: `${kind} has no option ${option}.` };
  }
  if (kind === "tasks") {
    return rest.length === 0 ? { ok: true, command: { kind } } : { ok: false, message: "tasks takes nothing after it." };
  }
  if (kind === "compare-fill") {
    const [table = "", paper, ...others] = rest;
    if (table === "" || paper === "" || others.length > 0) {
      return { ok: false, message: "compare-fill needs a table, and may name one paper in it." };
    }
    return { ok: true, command: paper === undefined ? { kind, table } : { kind, table, paper } };
  }
  if (kind === "extract-claims" || kind === "summarize") {
    const [paper = "", ...others] = rest;
    return paper === "" || others.length > 0 ? { ok: false, message: `${kind} needs one paper.` } : { ok: true, command: { kind, paper } };
  }
  const topic = rest.join(" ").replace(/\s+/gu, " ").trim();
  return kind === "find-papers" && topic !== "" && topic.length <= maxTopic
    ? { ok: true, command: { kind, topic } }
    : { ok: false, message: `find-papers needs a topic of 1 to ${String(maxTopic)} characters.` };
}

function taskLine(task: CliTask): string {
  const state = stateNames.get(task.state) ?? task.state;
  const result = task.state === "succeeded" ? `${String(task.proposed)} proposed, ${String(task.waiting)} waiting for the person` : (task.problem ?? "");
  return [state, task.kind, task.subject, task.startedAt, result]
    .filter((part) => part !== "")
    .map(oneLine)
    .join(" · ");
}

async function listTasks(call: CallApp): Promise<CommandResult> {
  const answer = await call("tasks:list");
  if (!answer.ok) {
    return { ok: false, text: answer.message };
  }
  const tasks = readTasks(answer.value);
  if (tasks === undefined) {
    return { ok: false, text: "Kowhai sent a task list this command does not understand." };
  }
  if (tasks.length === 0) {
    return { ok: true, text: "No jobs yet." };
  }
  const left = tasks.length - shownTasks;
  return { ok: true, text: [...tasks.slice(0, shownTasks).map(taskLine), ...(left > 0 ? [`${String(left)} older jobs are under 任務.`] : [])].join("\n") };
}

async function startJob(channel: string, input: unknown, call: CallApp): Promise<CommandResult> {
  const answer = await call(channel, input);
  if (!answer.ok) {
    return { ok: false, text: answer.message };
  }
  const reply = readJobStartReply(answer.value);
  if (reply === undefined) {
    return { ok: false, text: "Kowhai sent an answer this command does not understand." };
  }
  if (!reply.ok) {
    return { ok: false, text: `Not started. ${oneLine(reply.message)}` };
  }
  const started =
    reply.place === undefined
      ? "Started, not finished. It takes a few minutes"
      : `Queued, number ${String(reply.place)} in line: Kowhai runs a few AI jobs at a time and starts this one when a running job ends. It then takes a few minutes`;
  return { ok: true, text: `${started} and shows in Kowhai under 任務.\nWhat it finds waits for the person to accept.` };
}

type Found<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly text: string };

export function findComparison(tables: readonly CliComparison[], wanted: string): Found<CliComparison> {
  const named = wanted.trim().toLowerCase();
  const exact = tables.filter((table) => table.id === wanted || table.name.trim().toLowerCase() === named);
  const found = exact.length > 0 ? exact : wanted.length < shortestIdStart ? [] : tables.filter((table) => table.id.startsWith(wanted));
  const [first, ...others] = found;
  if (first === undefined) {
    return { ok: false, text: `No comparison table ${wanted}. \`comparisons\` lists them.` };
  }
  return others.length === 0 ? { ok: true, value: first } : { ok: false, text: `${wanted} fits ${String(found.length)} comparison tables. Give its id.` };
}

async function paperIdOf(wanted: string, call: CallApp): Promise<Found<string>> {
  const listed = await call("library:list-papers");
  if (!listed.ok) {
    return { ok: false, text: listed.message };
  }
  const library = readLibrary(listed.value);
  if (library === undefined) {
    return { ok: false, text: "Kowhai sent a paper list this command does not understand." };
  }
  const paper = findPaperId(library, wanted);
  return paper.ok ? paper : { ok: false, text: paper.message };
}

async function fillComparison(command: Extract<JobCommand, { kind: "compare-fill" }>, call: CallApp): Promise<CommandResult> {
  const listed = await call("comparisons:list");
  if (!listed.ok) {
    return { ok: false, text: listed.message };
  }
  const tables = readComparisons(listed.value);
  if (tables === undefined) {
    return { ok: false, text: "Kowhai sent a list of comparison tables this command does not understand." };
  }
  const table = findComparison(tables, command.table);
  if (!table.ok) {
    return table;
  }
  if (command.paper === undefined) {
    return startJob("jobs:compare-fill", { comparisonId: table.value.id }, call);
  }
  const paper = await paperIdOf(command.paper, call);
  return paper.ok ? startJob("jobs:compare-fill", { comparisonId: table.value.id, paperId: paper.value }, call) : paper;
}

export async function runJobCommand(command: JobCommand, call: CallApp): Promise<CommandResult> {
  if (command.kind === "tasks") {
    return listTasks(call);
  }
  if (command.kind === "find-papers") {
    return startJob("jobs:find-papers", command.topic, call);
  }
  if (command.kind === "compare-fill") {
    return fillComparison(command, call);
  }
  const paper = await paperIdOf(command.paper, call);
  return paper.ok ? startJob(`jobs:${command.kind}`, paper.value, call) : paper;
}
