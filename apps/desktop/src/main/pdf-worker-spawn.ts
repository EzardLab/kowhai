import { join } from "node:path";
import { app, utilityProcess } from "electron";
import type { PdfWorkerChild } from "./pdf-parse-client";
import { pdfWorkerEnv } from "./pdf-worker-env";

const heapMegabytes = 1024;

export function spawnPdfWorker(): PdfWorkerChild {
  const child = utilityProcess.fork(join(__dirname, "pdf-worker.js"), [], {
    serviceName: "Kowhai PDF reader",
    env: pdfWorkerEnv(process.env),
    execArgv: [`--max-old-space-size=${String(heapMegabytes)}`],
  });
  return {
    send: (request) => {
      child.postMessage(request);
    },
    onMessage: (listener) => {
      child.on("message", listener);
    },
    onExit: (listener) => {
      child.on("exit", listener);
    },
    memoryBytes: () => {
      const metric = app.getAppMetrics().find((process) => process.pid === child.pid);
      return metric === undefined ? undefined : metric.memory.workingSetSize * 1024;
    },
    kill: () => {
      child.kill();
    },
  };
}
