import { bindings, defineConfig, exports } from "cf/config";

const workerName = "kowhai-sync";

export default defineConfig({
  worker: {
    name: workerName,
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-01",
    env: {
      LIBRARY: bindings.durableObject({ worker: workerName, exportName: "LibraryIndex" }),
      USAGE: bindings.durableObject({ worker: workerName, exportName: "AccountUsage" }),
      FILES: bindings.r2({ name: "kowhai-sync-files" }),
      SYNC_TOKEN: bindings.secret(),
    },
    exports: {
      LibraryIndex: exports.durableObject({ storage: "sqlite" }),
      AccountUsage: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
