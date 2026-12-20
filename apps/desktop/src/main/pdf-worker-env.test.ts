import { describe, expect, it } from "vitest";
import { pdfWorkerEnv } from "./pdf-worker-env";

describe("pdfWorkerEnv", () => {
  it("passes no tokens, keys or secrets to the PDF worker", () => {
    const env = pdfWorkerEnv({
      ANTHROPIC_API_KEY: "sk-ant",
      CLAUDE_CODE_OAUTH_TOKEN: "oauth",
      GOOGLE_OAUTH_CLIENT_SECRET: "secret",
      GOOGLE_OAUTH_CLIENT_ID: "client",
      GITHUB_TOKEN: "ghp",
      HOME: "/home/someone",
      PATH: "/usr/bin",
      NODE_OPTIONS: "--require evil.js",
      ELECTRON_RUN_AS_NODE: "1",
      KOWHAI_SAMPLE_LIBRARY: "1",
    });
    expect(env).toEqual({});
  });

  it("keeps the few system variables a process needs to start", () => {
    expect(pdfWorkerEnv({ SystemRoot: "C:\\Windows", TEMP: "C:\\Temp", TMPDIR: "/tmp", LANG: "en_US.UTF-8", SECRET: "x" })).toEqual({
      SystemRoot: "C:\\Windows",
      TEMP: "C:\\Temp",
      TMPDIR: "/tmp",
      LANG: "en_US.UTF-8",
    });
  });

  it("skips variables without a value", () => {
    expect(pdfWorkerEnv({ TEMP: undefined })).toEqual({});
  });
});
