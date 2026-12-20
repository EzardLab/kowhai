import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultPdfParseLimits, PdfParseClient, type PdfParseLimits } from "./pdf-parse-client";
import { maxPageCharacters, maxPdfBytes } from "./pdf-worker-protocol";
import { FakePdfWorker, FakeWorkers, inProcessPdfWorker, silentPdfWorker } from "./testing/fake-pdf-worker";

const samplePath = join(import.meta.dirname, "../../e2e/fixtures/sample-paper.pdf");
const brokenPdf = new TextEncoder().encode("%PDF-1.7\nthis is not the rest of a PDF\n%%EOF\n");
const limits: PdfParseLimits = { ...defaultPdfParseLimits, timeoutMs: 1000, memoryCheckMs: 100, idleMs: 5000 };

function crashingWorker(): FakePdfWorker {
  return new FakePdfWorker((_request, worker) => {
    queueMicrotask(() => {
      worker.exit(134);
    });
  });
}

describe("PdfParseClient", () => {
  it("reads the pages of a PDF in the worker process", async () => {
    const workers = new FakeWorkers(inProcessPdfWorker);
    const client = new PdfParseClient(workers.spawn, limits);
    const result = await client.pages(await readFile(samplePath));
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.value[0]).toContain("Kowhai sample paper");
    expect(workers.spawned).toHaveLength(1);
    expect(workers.spawned[0]?.sent[0]?.task).toBe("pages");
  });

  it("counts the pages of a PDF in the worker process", async () => {
    const client = new PdfParseClient(new FakeWorkers(inProcessPdfWorker).spawn, limits);
    expect(await client.count(await readFile(samplePath))).toEqual({ ok: true, value: 1 });
  });

  it("reports a PDF the parser cannot read and keeps working", async () => {
    const workers = new FakeWorkers(inProcessPdfWorker);
    const client = new PdfParseClient(workers.spawn, limits);
    expect(await client.pages(brokenPdf)).toMatchObject({ ok: false, error: { kind: "unreadable" } });
    expect(await client.count(brokenPdf)).toMatchObject({ ok: false, error: { kind: "unreadable" } });
    expect(await client.pages(await readFile(samplePath))).toMatchObject({ ok: true });
  });

  it("refuses bytes that are not a PDF without starting a worker", async () => {
    const workers = new FakeWorkers(inProcessPdfWorker);
    const client = new PdfParseClient(workers.spawn, limits);
    expect(await client.pages(new TextEncoder().encode("<html>not a pdf</html>"))).toEqual({ ok: false, error: { kind: "not-a-pdf" } });
    expect(await client.count(new Uint8Array())).toEqual({ ok: false, error: { kind: "not-a-pdf" } });
    expect(workers.spawned).toHaveLength(0);
  });

  it("refuses a file over the size limit without starting a worker", async () => {
    const workers = new FakeWorkers(inProcessPdfWorker);
    const client = new PdfParseClient(workers.spawn, { ...limits, maxBytes: 16 });
    const big = new TextEncoder().encode("%PDF-1.7 and a lot more than sixteen bytes");
    expect(await client.pages(big)).toEqual({ ok: false, error: { kind: "too-large", bytes: big.byteLength, limit: 16 } });
    expect(workers.spawned).toHaveLength(0);
  });

  it("sets the size limit at 200 MB and the time limit at 30 seconds by default", () => {
    expect(defaultPdfParseLimits.maxBytes).toBe(200 * 1024 * 1024);
    expect(maxPdfBytes).toBe(defaultPdfParseLimits.maxBytes);
    expect(defaultPdfParseLimits.timeoutMs).toBe(30_000);
  });

  it("reports a worker that crashes, and starts a fresh one for the next PDF", async () => {
    let made = 0;
    const workers = new FakeWorkers(() => ((made += 1) === 1 ? crashingWorker() : inProcessPdfWorker()));
    const client = new PdfParseClient(workers.spawn, limits);
    expect(await client.pages(await readFile(samplePath))).toMatchObject({ ok: false, error: { kind: "crashed" } });
    expect(await client.pages(await readFile(samplePath))).toMatchObject({ ok: true });
    expect(workers.spawned).toHaveLength(2);
  });

  it("reports a worker that cannot start", async () => {
    const client = new PdfParseClient(() => {
      throw new Error("no utility process");
    }, limits);
    expect(await client.pages(await readFile(samplePath))).toEqual({ ok: false, error: { kind: "crashed", message: "no utility process" } });
  });

  it("stops a worker that answers with something other than a reply", async () => {
    let made = 0;
    const liar = (): FakePdfWorker =>
      new FakePdfWorker((request, worker) => {
        worker.reply({ id: request.id, answer: { task: "pages", ok: true, pages: [{ toString: "evil" }] } });
      });
    const workers = new FakeWorkers(() => ((made += 1) === 1 ? liar() : inProcessPdfWorker()));
    const client = new PdfParseClient(workers.spawn, limits);
    expect(await client.pages(await readFile(samplePath))).toMatchObject({ ok: false, error: { kind: "crashed" } });
    expect(workers.spawned[0]?.killed).toBe(true);
    expect(await client.pages(await readFile(samplePath))).toMatchObject({ ok: true });
  });

  it("refuses a reply with more text than main will take", async () => {
    const flood = new FakeWorkers(
      () =>
        new FakePdfWorker((request, worker) => {
          worker.reply({ id: request.id, answer: { task: "pages", ok: true, pages: ["x".repeat(maxPageCharacters + 1)] } });
        }),
    );
    const client = new PdfParseClient(flood.spawn, limits);
    expect(await client.pages(await readFile(samplePath))).toEqual({
      ok: false,
      error: { kind: "too-much-text", characters: maxPageCharacters + 1, limit: maxPageCharacters },
    });
  });

  it("reuses one worker for PDFs read one after another", async () => {
    const workers = new FakeWorkers(inProcessPdfWorker);
    const client = new PdfParseClient(workers.spawn, limits);
    const bytes = await readFile(samplePath);
    await client.pages(bytes);
    await client.count(bytes);
    expect(workers.spawned).toHaveLength(1);
  });

  it("reads one PDF at a time", async () => {
    const workers = new FakeWorkers(inProcessPdfWorker);
    const client = new PdfParseClient(workers.spawn, limits);
    const bytes = await readFile(samplePath);
    const [first, second] = await Promise.all([client.pages(bytes), client.count(bytes)]);
    expect(first).toMatchObject({ ok: true });
    expect(second).toEqual({ ok: true, value: 1 });
    expect(workers.spawned.map((worker) => worker.sent.map((request) => request.task))).toEqual([["pages", "count"]]);
  });

  describe("with a fake clock", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function countingWorker(): FakePdfWorker {
      return new FakePdfWorker((request, worker) => {
        queueMicrotask(() => {
          worker.reply({ id: request.id, answer: { task: "count", ok: true, pages: 3 } });
        });
      });
    }

    it("stops a parse that hangs past the time limit, and starts a fresh worker for the next PDF", async () => {
      let made = 0;
      const workers = new FakeWorkers(() => ((made += 1) === 1 ? silentPdfWorker() : countingWorker()));
      const client = new PdfParseClient(workers.spawn, limits);
      const bytes = new TextEncoder().encode("%PDF-1.7 hangs forever");
      const hanging = client.pages(bytes);
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(limits.timeoutMs);
      expect(await hanging).toEqual({ ok: false, error: { kind: "timed-out", seconds: 1 } });
      expect(workers.spawned[0]?.killed).toBe(true);
      const next = client.count(bytes);
      await vi.advanceTimersByTimeAsync(0);
      expect(await next).toEqual({ ok: true, value: 3 });
      expect(workers.spawned).toHaveLength(2);
    });

    it("stops a parse that uses more memory than the limit", async () => {
      const workers = new FakeWorkers(silentPdfWorker);
      const client = new PdfParseClient(workers.spawn, limits);
      const parse = client.pages(new TextEncoder().encode("%PDF-1.7 eats memory"));
      await vi.advanceTimersByTimeAsync(0);
      const worker = workers.spawned[0];
      expect(worker).toBeDefined();
      if (worker === undefined) {
        return;
      }
      worker.memory = limits.maxMemoryBytes + 1;
      await vi.advanceTimersByTimeAsync(limits.memoryCheckMs);
      expect(await parse).toEqual({ ok: false, error: { kind: "out-of-memory", megabytes: limits.maxMemoryBytes / 1024 / 1024 } });
      expect(worker.killed).toBe(true);
    });

    it("stops a worker that has been idle for a while", async () => {
      const workers = new FakeWorkers(countingWorker);
      const client = new PdfParseClient(workers.spawn, limits);
      const counted = client.count(new TextEncoder().encode("%PDF-1.7"));
      await vi.advanceTimersByTimeAsync(0);
      expect(await counted).toEqual({ ok: true, value: 3 });
      expect(workers.spawned[0]?.killed).toBe(false);
      await vi.advanceTimersByTimeAsync(limits.idleMs);
      expect(workers.spawned[0]?.killed).toBe(true);
    });

    it("stops the worker and answers a waiting parse when the app closes", async () => {
      const workers = new FakeWorkers(silentPdfWorker);
      const client = new PdfParseClient(workers.spawn, limits);
      const parse = client.pages(new TextEncoder().encode("%PDF-1.7"));
      await vi.advanceTimersByTimeAsync(0);
      client.close();
      expect(await parse).toMatchObject({ ok: false, error: { kind: "crashed" } });
      expect(workers.spawned[0]?.killed).toBe(true);
    });
  });
});
