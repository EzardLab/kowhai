import { describe, expect, it } from "vitest";
import type { SyncStatus } from "../../shared/bridge";
import { describeSync, shortSync } from "./sync-status";

const status = (overrides: Partial<SyncStatus>): SyncStatus => ({ mode: "folder", state: "ok", message: "Synced.", deviceId: "device", ...overrides });

describe("describeSync", () => {
  it("reads each state in Traditional Chinese and keeps main's own message", () => {
    expect(describeSync(null)).toBe("載入中");
    expect(describeSync(status({ mode: "off" }))).toBe("同步已關閉");
    expect(describeSync(status({ mode: "drive", state: "never" }))).toBe("已登入 Google Drive，還沒同步過");
    expect(describeSync(status({ state: "never" }))).toBe("還沒同步過");
    expect(describeSync(status({ state: "syncing" }))).toBe("同步中");
    expect(describeSync(status({ state: "ok", message: "Synced. 2 changes" }))).toBe("Synced. 2 changes");
    expect(describeSync(status({ state: "failed", message: "offline" }))).toBe("同步失敗：offline");
  });
});

describe("shortSync", () => {
  it("gives a few words for the top bar", () => {
    expect(shortSync(null)).toBe("載入中");
    expect(shortSync(status({ mode: "off" }))).toBe("同步已關閉");
    expect(shortSync(status({ state: "never" }))).toBe("還沒同步");
    expect(shortSync(status({ state: "syncing" }))).toBe("同步中");
    expect(shortSync(status({ state: "ok" }))).toBe("已同步");
    expect(shortSync(status({ state: "failed" }))).toBe("同步失敗");
  });
});
