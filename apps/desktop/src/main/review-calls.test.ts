import { existsSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addPaper, ensureMember, getClaim, openLibrary, proposeClaims, startJob, type Library, type Member } from "@kowhai/core";
import { decodeDeviceFile, encodeDeviceFile } from "@kowhai/sync";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { isReviewOutcome, isReviewPapers, parseConfirmInput, parseRejectInput, reviewChannels } from "../shared/review";
import type { IpcHandle } from "./library-calls";
import { LibraryHost } from "./library-host";
import { confirmClaim, listReview, rejectReviewClaim, serveReview, type ReviewHost } from "./review-calls";

const fixturePath = join(import.meta.dirname, "../../e2e/fixtures/review-library.kowhai");
const owner = { id: "owner", name: "Owner", color: "#F2B705" } as const;

function steppingLibrary(doc: Y.Doc): Library {
  let id = 0;
  let second = 0;
  return openLibrary(doc, {
    newId: () => `sample-${String((id += 1)).padStart(3, "0")}`,
    now: () => new Date(Date.UTC(2026, 11, 14, 9, 0, (second += 1))).toISOString(),
  });
}

function seedReviewSample(library: Library): Member {
  const member = ensureMember(library, owner);
  if (!member.ok) {
    throw new Error(member.message);
  }
  const paper = addPaper(library, owner.id, {
    csl: { type: "article-journal", title: "Attention Is All You Need", author: [{ given: "Ashish", family: "Vaswani" }] },
    pageCount: 15,
  });
  if (!paper.ok) {
    throw new Error(paper.message);
  }
  const job = startJob(library, owner.id, { kind: "extract-claims", paperIds: [paper.value.id] });
  if (!job.ok) {
    throw new Error(job.message);
  }
  const proposed = proposeClaims(library, {
    jobId: job.value.id,
    paperId: paper.value.id,
    claims: [
      {
        text: "Transformer 只用注意力機制，完全不用遞迴或卷積。",
        page: 1,
        quote: { exact: "based solely on attention mechanisms, dispensing with recurrence and convolutions entirely", prefix: "a new simple network architecture, the Transformer, ", suffix: "." },
        quoteCheck: "matched",
      },
      {
        text: "WMT 2014 英德翻譯達到 28.4 BLEU。",
        page: 7,
        quote: { exact: "achieves 28.4 BLEU on the WMT 2014 English-to-German translation task", prefix: "Our model ", suffix: ", improving over the existing best results" },
        quoteCheck: "other-page",
      },
      {
        text: "訓練只需要八張 P100 GPU 三天半。",
        page: 7,
        quote: { exact: "training for 3.5 days on eight GPUs", prefix: "", suffix: "" },
        quoteCheck: "not-found",
      },
      {
        text: "多頭注意力讓模型同時看不同位置的不同表示子空間。",
        page: 4,
        quote: { exact: "jointly attend to information from different representation subspaces at different positions", prefix: "Multi-head attention allows the model to ", suffix: "." },
        quoteCheck: "matched",
      },
    ],
  });
  if (!proposed.ok) {
    throw new Error(proposed.message);
  }
  return member.value;
}

function sampleHost(): ReviewHost {
  const library = steppingLibrary(new Y.Doc());
  const member = seedReviewSample(library);
  return { library, owner: () => member };
}

class FakeIpc implements IpcHandle {
  readonly #handlers = new Map<string, (event: unknown, input: unknown) => unknown>();

  readonly handle = (channel: string, listener: (event: unknown, input: unknown) => unknown): void => {
    this.#handlers.set(channel, listener);
  };

  async invoke(channel: string, input?: unknown): Promise<unknown> {
    const handler = this.#handlers.get(channel);
    if (handler === undefined) {
      throw new Error(`No handler for ${channel}`);
    }
    return await handler({}, input);
  }
}

describe("review calls in main", () => {
  it("lists papers that have claims, with 1-based pages and the quote check", () => {
    const [paper, ...rest] = listReview(sampleHost().library);
    expect(rest).toEqual([]);
    expect(paper?.title).toBe("Attention Is All You Need");
    expect(paper?.claims.map((claim) => [claim.page, claim.quoteCheck, claim.state])).toEqual([
      [2, "matched", "pending"],
      [8, "other-page", "pending"],
      [8, "not-found", "pending"],
      [5, "matched", "pending"],
    ]);
  });

  it("confirms a claim as the owner, keeping the original text when it was edited", () => {
    const host = sampleHost();
    const claimId = listReview(host.library)[0]?.claims[0]?.id ?? "";
    expect(confirmClaim(host, { claimId, text: "Transformer 不用遞迴也不用卷積。" })).toEqual({ ok: true });
    const claim = getClaim(host.library, claimId);
    expect(claim?.state).toBe("verified");
    expect(claim?.text).toBe("Transformer 不用遞迴也不用卷積。");
    expect(listReview(host.library)[0]?.claims[0]).toMatchObject({ state: "verified", originalText: "Transformer 只用注意力機制，完全不用遞迴或卷積。" });
    expect(confirmClaim(host, { claimId })).toEqual({ ok: false, message: "這個論點已經處理過，或已不存在。" });
  });

  it("rejects a claim only with a reason", () => {
    const host = sampleHost();
    const claimId = listReview(host.library)[0]?.claims[2]?.id ?? "";
    expect(rejectReviewClaim(host, { claimId, reason: "  " })).toMatchObject({ ok: false });
    expect(rejectReviewClaim(host, { claimId, reason: "原文找不到這句" })).toEqual({ ok: true });
    expect(listReview(host.library)[0]?.claims[2]).toMatchObject({ state: "rejected", reason: "原文找不到這句" });
    expect(rejectReviewClaim(host, { claimId: "missing", reason: "x" })).toMatchObject({ ok: false });
  });

  it("serves list, confirm and reject over IPC and refuses unexpected input", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "kowhai-review-"));
    const host = await LibraryHost.open({ dataDir, mode: "off", store: undefined });
    seedReviewSample(host.library);
    const ipc = new FakeIpc();
    serveReview(ipc, host);
    const papers = await ipc.invoke(reviewChannels.list);
    expect(isReviewPapers(papers)).toBe(true);
    const claimId = isReviewPapers(papers) ? (papers[0]?.claims[1]?.id ?? "") : "";
    const outcome = await ipc.invoke(reviewChannels.confirm, { claimId });
    expect(isReviewOutcome(outcome) && outcome.ok).toBe(true);
    await expect(ipc.invoke(reviewChannels.reject, { claimId })).rejects.toThrow("Unexpected input for review:reject");
    await expect(ipc.invoke(reviewChannels.confirm, { claimId, text: 3 })).rejects.toThrow("Unexpected input");
    await host.close();
  });

  it("parses confirm and reject input", () => {
    expect(parseConfirmInput({ claimId: "a" })).toEqual({ claimId: "a" });
    expect(parseConfirmInput({ claimId: "a", text: "b" })).toEqual({ claimId: "a", text: "b" });
    expect(parseConfirmInput(null)).toBeUndefined();
    expect(parseRejectInput({ claimId: "a", reason: "b" })).toEqual({ claimId: "a", reason: "b" });
    expect(parseRejectInput({ claimId: "a" })).toBeUndefined();
  });

  it("keeps the e2e review library fixture in step with the sample (KOWHAI_WRITE_FIXTURES=1 rewrites it)", async () => {
    const doc = new Y.Doc();
    seedReviewSample(steppingLibrary(doc));
    if (process.env["KOWHAI_WRITE_FIXTURES"] === "1" || !existsSync(fixturePath)) {
      await writeFile(fixturePath, encodeDeviceFile(Y.encodeStateAsUpdate(doc)));
    }
    const update = decodeDeviceFile(await readFile(fixturePath));
    expect(update).toBeDefined();
    const fromFixture = new Y.Doc();
    Y.applyUpdate(fromFixture, update ?? new Uint8Array());
    expect(listReview(steppingLibrary(fromFixture))).toEqual(listReview(steppingLibrary(doc)));
  });
});
