import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFindPapersJob, type FindPapersJobInput, type FindPapersResult } from "@kowhai/agent-runner";
import { addPaper, ensureMember, listJobs, listPaperCandidates, listPapers, openLibrary, type Library } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { findPapersChannels, isCandidateList, isCandidateOutcome, isFindPapersReport, parseCandidateReject, parseTopic } from "../shared/find-papers";
import { parseLookupRecordings, replayLookupHttp } from "./boundaries/lookup-recordings";
import { JobScheduler } from "./job-scheduler";
import {
  authorLine,
  confirmCandidate,
  findPapersLookup,
  FindPapersService,
  listCandidates,
  lookupRecordingsEnv,
  rejectCandidate,
  serveFindPapers,
  yearOf,
  type FindPapersHost,
} from "./find-papers-calls";
import type { IpcHandle } from "./library-calls";
import { LibraryHost } from "./library-host";

const recordings = join(import.meta.dirname, "../../e2e/fixtures/find-papers-lookup.json");
const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;

const found: FindPapersResult = {
  ok: true,
  papers: [
    { title: "A reduced-order digital twin of a heated test loop", doi: "10.5555/kowhai.synthetic.1", reason: "Builds and validates a loop twin against plant data." },
    { title: "Physics-informed surrogates for natural circulation loops", arxivId: "2405.99901", reason: "Trains a surrogate that runs fast enough for online use." },
    { title: "Sensor validation for reactor monitoring", doi: "10.5555/kowhai.synthetic.3", reason: "Covers the sensor checks a twin depends on." },
    { title: "Digital twins for thermal hydraulics: a review", doi: "10.5555/kowhai.synthetic.404", reason: "Surveys twins for thermal hydraulics." },
  ],
  run: { ok: true, text: "", structured: undefined, sessionId: "session-1", numTurns: 6, durationMs: 1, costUsd: undefined, claudePath: "claude" },
};

function setup(): FindPapersHost {
  let id = 0;
  let second = 0;
  const library: Library = openLibrary(new Y.Doc(), {
    newId: () => `id-${String((id += 1)).padStart(3, "0")}`,
    now: () => new Date(Date.UTC(2026, 11, 17, 9, 0, (second += 1))).toISOString(),
  });
  const member = ensureMember(library, owner);
  if (!member.ok) {
    throw new Error(member.message);
  }
  const paper = addPaper(library, owner.id, { csl: { type: "article-journal", title: "Sensor validation for reactor monitoring" }, doi: "10.5555/kowhai.synthetic.3" });
  if (!paper.ok) {
    throw new Error(paper.message);
  }
  return { library, owner: () => member.value };
}

function service(host: FindPapersHost, seen: FindPapersJobInput[] = [], env: Readonly<Record<string, string | undefined>> = {}): FindPapersService {
  return new FindPapersService(host, {
    lookup: findPapersLookup({ [lookupRecordingsEnv]: recordings }),
    env,
    run: (library, input) => {
      seen.push(input);
      return runFindPapersJob(library, { ...input, find: () => Promise.resolve(found) });
    },
  });
}

describe("FindPapersService", () => {
  it("runs a job as the owner and reports what happened to each found paper", async () => {
    const host = setup();
    const seen: FindPapersJobInput[] = [];
    const report = await service(host, seen, { KOWHAI_CLAUDE_PATH: "/opt/claude" }).start("digital twins of heated test loops");
    expect(seen[0]).toMatchObject({ topic: "digital twins of heated test loops", requestedBy: "owner", claudePath: "/opt/claude", timeoutMs: 900_000 });
    expect(isFindPapersReport(report)).toBe(true);
    expect(report).toEqual({
      ok: true,
      summary: "4 found, 2 proposed, 1 already known, 1 could not be looked up",
      found: [
        { title: "A reduced-order digital twin of a heated test loop", doi: "10.5555/kowhai.synthetic.1", outcome: "proposed" },
        { title: "Physics-informed surrogates for natural circulation loops", arxivId: "2405.99901", outcome: "proposed" },
        { title: "Sensor validation for reactor monitoring", doi: "10.5555/kowhai.synthetic.3", outcome: "in-library" },
        { title: "Digital twins for thermal hydraulics: a review", doi: "10.5555/kowhai.synthetic.404", outcome: "not-resolved", message: "No record for DOI 10.5555/kowhai.synthetic.404" },
      ],
    });
    expect(listJobs(host.library)[0]).toMatchObject({ kind: "find-papers", outcome: "succeeded", topic: "digital twins of heated test loops" });
  });

  it("queues a search past the limit, joins one on the same topic, and stops each on its own", async () => {
    const host = setup();
    const releases: (() => void)[] = [];
    const finder = new FindPapersService(
      host,
      {
        lookup: findPapersLookup({ [lookupRecordingsEnv]: recordings }),
        env: {},
        run: (library, input) =>
          runFindPapersJob(library, {
            ...input,
            find: (options) =>
              new Promise((resolve) => {
                releases.push(() => {
                  resolve(options.signal?.aborted === true ? { ok: false, error: { kind: "cancelled" } } : found);
                });
              }),
          }),
      },
      new JobScheduler({ limit: 1 }),
    );
    const first = finder.submit("loop twins");
    const second = finder.submit("another topic");
    expect(finder.running).toBe(true);
    expect(finder.scheduler.runningJobs).toEqual([listJobs(host.library)[0]?.id]);
    expect(finder.scheduler.place(second.id)).toBe(1);
    expect(finder.submit("Loop twins")).toMatchObject({ id: first.id, joined: true });
    expect(finder.scheduler.cancel(second.id)).toBe(true);
    expect(await second.result).toEqual({ ok: false, reason: "cancelled", message: "已停止找論文。" });
    expect(listJobs(host.library)).toHaveLength(1);
    expect(finder.scheduler.cancel(first.id)).toBe(true);
    releases[0]?.();
    expect(await first.result).toEqual({ ok: false, reason: "cancelled", message: "已停止找論文。" });
    expect(finder.running).toBe(false);
    expect(finder.scheduler.stopAll()).toBe(0);
    expect(listJobs(host.library)[0]).toMatchObject({ outcome: "cancelled" });
  });

  it("explains a missing Claude Code", async () => {
    const host = setup();
    const finder = new FindPapersService(host, {
      lookup: findPapersLookup({ [lookupRecordingsEnv]: recordings }),
      env: {},
      run: (library, input) => runFindPapersJob(library, { ...input, find: () => Promise.resolve({ ok: false, error: { kind: "not-installed", searched: ["/usr/bin/claude"] } }) }),
    });
    expect(await finder.start("loop twins")).toEqual({ ok: false, reason: "not-installed", message: "找不到 Claude Code。請先安裝並登入 Claude Code。" });
  });
});

describe("candidates", () => {
  it("lists found papers newest first with looked-up metadata, adds one and rejects one", async () => {
    const host = setup();
    await service(host).start("loop twins");
    const listed = listCandidates(host.library);
    expect(isCandidateList(listed)).toBe(true);
    expect(listed).toEqual([
      {
        id: listed[0]?.id,
        title: "Physics-informed surrogates for natural circulation loops",
        authors: "Tanaka、Novak、Haddad 等",
        year: "2024",
        doi: "10.48550/arxiv.2405.99901",
        arxivId: "2405.99901",
        reason: "Trains a surrogate that runs fast enough for online use.",
        state: "pending",
      },
      {
        id: listed[1]?.id,
        title: "A reduced-order digital twin of a heated test loop",
        authors: "Rivera、Okafor",
        year: "2025",
        venue: "Journal of Synthetic Test Data",
        doi: "10.5555/kowhai.synthetic.1",
        reason: "Builds and validates a loop twin against plant data.",
        state: "pending",
      },
    ]);
    const [surrogates, twin] = listed;
    if (surrogates === undefined || twin === undefined) {
      throw new Error("expected two candidates");
    }
    expect(confirmCandidate(host, twin.id)).toEqual({ ok: true });
    expect(listPapers(host.library).map((paper) => paper.csl.title)).toContain("A reduced-order digital twin of a heated test loop");
    expect(confirmCandidate(host, twin.id)).toEqual({ ok: false, message: "這篇論文已經處理過，或已不存在。" });
    expect(rejectCandidate(host, { candidateId: surrogates.id, reason: "  " })).toEqual({ ok: false, message: "請寫下退回的原因。" });
    expect(rejectCandidate(host, { candidateId: surrogates.id, reason: "跟主題無關" })).toEqual({ ok: true });
    expect(listCandidates(host.library).map((candidate) => [candidate.state, candidate.rejectReason])).toEqual([
      ["rejected", "跟主題無關"],
      ["verified", undefined],
    ]);
    const rejected = listCandidates(host.library).find((candidate) => candidate.state === "rejected");
    expect(rejected?.reason).toBe(surrogates.reason);
    expect(rejected?.reason).not.toBe("跟主題無關");
    expect(listPaperCandidates(host.library, { state: "pending" })).toEqual([]);
  });

  it("reads author names and the year from CSL", () => {
    expect(authorLine({ author: [{ literal: "CERN" }, { given: "Ada" }, { family: "" }] })).toBe("CERN、Ada");
    expect(authorLine({})).toBe("");
    expect(yearOf({ issued: { "date-parts": [["2021"]] } })).toBe("2021");
    expect(yearOf({ issued: { literal: "spring" } })).toBeUndefined();
  });
});

describe("input and output checks", () => {
  it("accepts a topic of normal length and collapses spaces", () => {
    expect(parseTopic("  loop \n twins ")).toBe("loop twins");
    expect(parseTopic("   ")).toBeUndefined();
    expect(parseTopic("x".repeat(501))).toBeUndefined();
    expect(parseTopic(42)).toBeUndefined();
    expect(parseCandidateReject({ candidateId: "c1", reason: "no" })).toEqual({ candidateId: "c1", reason: "no" });
    expect(parseCandidateReject({ candidateId: "", reason: "no" })).toBeUndefined();
    expect(isCandidateOutcome({ ok: false })).toBe(false);
    expect(isFindPapersReport({ ok: true, summary: "", found: [{ title: "x", outcome: "maybe" }] })).toBe(false);
  });

  it("replays recorded doi.org answers and fails on anything not recorded", async () => {
    const http = replayLookupHttp(parseLookupRecordings('[{"url":"https://doi.org/10.5555/A","status":404,"contentType":"text/html","body":""}]'));
    expect(await http("https://doi.org/10.5555/a", {})).toEqual({ status: 404, contentType: "text/html", body: "" });
    await expect(http("https://doi.org/10.5555/b", {})).rejects.toThrow("No recording");
    expect(() => parseLookupRecordings('[{"url":1}]')).toThrow("JSON array");
  });

  it("serves every channel through main's typed calls", async () => {
    const host = await LibraryHost.open({ dataDir: await mkdtemp(join(tmpdir(), "kowhai-find-")), mode: "off", store: undefined });
    const handlers = new Map<string, (event: unknown, input: unknown) => unknown>();
    const ipc: IpcHandle = { handle: (channel, listener) => handlers.set(channel, listener) };
    serveFindPapers(ipc, host, service(host));
    expect([...handlers.keys()].sort()).toEqual(Object.values(findPapersChannels).sort());
    const call = (channel: string, input: unknown): unknown => handlers.get(channel)?.(null, input);
    expect(call(findPapersChannels.running, null)).toBe(false);
    expect(() => call(findPapersChannels.start, "")).toThrow(TypeError);
    expect(await call(findPapersChannels.start, "loop twins")).toMatchObject({ ok: true });
    const listed = call(findPapersChannels.candidates, null);
    expect(isCandidateList(listed) && listed.length).toBe(3);
    expect(() => call(findPapersChannels.reject, { candidateId: "x" })).toThrow(TypeError);
    expect(call(findPapersChannels.confirm, "missing")).toEqual({ ok: false, message: "這篇論文已經處理過，或已不存在。" });
    await host.close();
  });
});
