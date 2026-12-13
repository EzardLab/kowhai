import { describe, expect, it } from "vitest";
import type { SyncOverview, SyncStatus } from "../../shared/bridge";
import { describeSchedule, describeSync, shortSync } from "./sync-status";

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

describe("describeSchedule", () => {
  const overview = (overrides: Partial<SyncOverview>): SyncOverview => ({
    status: status({}),
    autoSync: true,
    lastSyncedAt: null,
    nextSyncAt: null,
    failuresInARow: 0,
    ...overrides,
  });
  const now = 10 * 60 * 60_000;

  it("says nothing while loading or with sync off", () => {
    expect(describeSchedule(null, now)).toEqual([]);
    expect(describeSchedule(overview({ status: status({ mode: "off" }) }), now)).toEqual([]);
  });

  it("gives the last sync and the next one", () => {
    expect(describeSchedule(overview({ lastSyncedAt: now - 20_000, nextSyncAt: now + 40_000 }), now)).toEqual([
      "上次同步：剛剛",
      "下次同步：一分鐘內",
    ]);
    expect(describeSchedule(overview({ lastSyncedAt: now - 5 * 60_000, nextSyncAt: now + 3 * 60_000 }), now)).toEqual([
      "上次同步：5 分鐘前",
      "下次同步：約 3 分鐘後",
    ]);
    expect(describeSchedule(overview({ lastSyncedAt: now - 3 * 60 * 60_000 }), now)).toEqual(["上次同步：3 小時前"]);
    expect(describeSchedule(overview({ lastSyncedAt: now - 2 * 24 * 60 * 60_000 }), now)).toEqual(["上次同步：2 天前"]);
  });

  it("counts failures and says when it tries again", () => {
    expect(describeSchedule(overview({ failuresInARow: 3, nextSyncAt: now + 20_000 }), now)).toEqual([
      "還沒有成功同步過",
      "連續失敗 3 次，一分鐘內再試",
    ]);
  });

  it("says when automatic sync is off", () => {
    expect(describeSchedule(overview({ autoSync: false, lastSyncedAt: now - 60_000 }), now)).toEqual([
      "上次同步：1 分鐘前",
      "自動同步已關閉，按「立即同步」才會同步",
    ]);
  });
});
