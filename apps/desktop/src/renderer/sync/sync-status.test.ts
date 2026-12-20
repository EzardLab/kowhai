import { describe, expect, it } from "vitest";
import type { PaperSyncSummary, SyncOverview, SyncStatus } from "../../shared/bridge";
import { describeRemote, describeSchedule, describeSync, shortSync } from "./sync-status";

const status = (overrides: Partial<SyncStatus>): SyncStatus => ({
  mode: "folder",
  state: "ok",
  message: "Synced.",
  deviceId: "device",
  problem: null,
  papers: null,
  uploading: null,
  foldersWaiting: 0,
  ...overrides,
});

const papers = (overrides: Partial<PaperSyncSummary>): PaperSyncSummary => ({
  uploaded: 0,
  downloaded: 0,
  notUploadedYet: 0,
  damaged: 0,
  failed: 0,
  problem: null,
  ...overrides,
});

describe("describeSync", () => {
  it("counts uploads while PDFs go up, and the files still waiting for their Drive folder", () => {
    expect(describeSync(status({ state: "syncing", uploading: { done: 3, total: 400 } }))).toBe("同步中，上傳 3／共 400 個 PDF");
    expect(describeSync(status({ state: "ok", foldersWaiting: 360 }))).toBe("已同步，還有 360 個檔案等著放進 Drive 資料夾，下次同步會接著放");
    expect(describeSync(status({ state: "ok", papers: papers({ uploaded: 40 }), foldersWaiting: 1 }))).toBe(
      "已同步，上傳 40 個 PDF，還有 1 個檔案等著放進 Drive 資料夾，下次同步會接著放",
    );
    expect(shortSync(status({ state: "syncing", uploading: { done: 3, total: 400 } }))).toBe("上傳 3/400");
  });

  it("reads each state in Traditional Chinese and keeps main's own message", () => {
    expect(describeSync(null)).toBe("載入中");
    expect(describeSync(status({ mode: "off" }))).toBe("同步已關閉");
    expect(describeSync(status({ mode: "drive", state: "never" }))).toBe("已登入 Google Drive，還沒同步過");
    expect(describeSync(status({ state: "never" }))).toBe("還沒同步過");
    expect(describeSync(status({ state: "syncing" }))).toBe("同步中");
    expect(describeSync(status({ state: "ok", message: "Synced. Read 2 device file(s)" }))).toBe("已同步");
    expect(describeSync(status({ state: "failed", message: "EACCES", problem: "other" }))).toBe("同步失敗：EACCES");
  });

  it("says why a sync failed in plain words", () => {
    const failed = (problem: SyncStatus["problem"]) => describeSync(status({ mode: "drive", state: "failed", message: "detail", problem }));
    expect(failed("offline")).toBe("連不上 Google Drive，請檢查網路，稍後會自動再試");
    expect(failed("sign-in")).toBe("Google 登入已失效，請重新登入");
    expect(failed("drive-full")).toBe("Google Drive 空間已滿，請先清出空間，稍後會自動再試");
    expect(failed("rate-limited")).toBe("Google Drive 暫時限制同步次數，稍後會自動再試");
    expect(failed("server")).toBe("Google Drive 暫時出錯，稍後會自動再試");
  });

  it("tells what happened to the PDFs, and that the library synced even when some PDFs did not", () => {
    expect(describeSync(status({ papers: papers({ downloaded: 2, uploaded: 1 }) }))).toBe("已同步，收到 2 個 PDF，上傳 1 個 PDF");
    expect(describeSync(status({ papers: papers({ uploaded: 1, failed: 2, problem: "drive-full" }) }))).toBe(
      "已同步，上傳 1 個 PDF，有 2 個 PDF 沒有同步：Google Drive 空間已滿，請先清出空間，稍後會再試",
    );
    expect(describeSync(status({ papers: papers({ problem: "offline" }) }))).toBe("已同步，有 PDF 沒有同步：連不上 Google Drive，請檢查網路，稍後會再試");
    expect(describeSync(status({ papers: papers({ notUploadedYet: 3, damaged: 1 }) }))).toBe(
      "已同步，3 篇論文的 PDF 還沒傳到雲端，要等有這個檔案的電腦開著 Kowhai 同步，1 個 PDF 檔案內容不對，沒有同步",
    );
  });
});

describe("describeSync with the Kowhai cloud", () => {
  const cloud = (overrides: Partial<SyncStatus>) => describeSync(status({ mode: "cloud", ...overrides }));

  it("names the Kowhai cloud, not Google Drive", () => {
    expect(cloud({ state: "never" })).toBe("使用 Kowhai 雲端，還沒同步過");
    expect(cloud({ state: "failed", problem: "offline" })).toBe("連不上 Kowhai 雲端，請檢查網路，稍後會自動再試");
    expect(cloud({ state: "failed", problem: "rate-limited" })).toBe("Kowhai 雲端暫時限制同步次數，稍後會自動再試");
    expect(cloud({ state: "failed", problem: "server" })).toBe("Kowhai 雲端暫時出錯，稍後會自動再試");
  });

  it("says the cloud is full the way it says Drive is full", () => {
    expect(cloud({ state: "failed", problem: "cloud-full" })).toBe("Kowhai 雲端已滿（空間或這個月的寫入次數用完了），稍後會自動再試");
    expect(cloud({ papers: papers({ uploaded: 1, failed: 2, problem: "cloud-full" }) })).toBe(
      "已同步，上傳 1 個 PDF，有 2 個 PDF 沒有同步：Kowhai 雲端已滿（空間或這個月的寫入次數用完了），稍後會再試",
    );
  });

  it("asks for the right token instead of a Google sign-in", () => {
    expect(cloud({ state: "failed", problem: "cloud-token" })).toBe("Kowhai 雲端不接受這個同步金鑰，請檢查 KOWHAI_SYNC_TOKEN");
    expect(shortSync(status({ mode: "cloud", state: "failed", problem: "cloud-token" }))).toBe("金鑰無效");
  });
});

describe("describeRemote", () => {
  it("says where the library syncs to", () => {
    expect(describeRemote(null)).toBe("");
    expect(describeRemote(status({ mode: "off" }))).toBe("");
    expect(describeRemote(status({ mode: "drive" }))).toBe("同步到 Google Drive");
    expect(describeRemote(status({ mode: "folder" }))).toBe("同步到測試資料夾");
    expect(describeRemote(status({ mode: "cloud" }))).toBe("同步到 Kowhai 雲端（開發測試用）");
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
    expect(shortSync(status({ state: "failed", problem: "offline" }))).toBe("離線");
    expect(shortSync(status({ state: "failed", problem: "sign-in" }))).toBe("需要重新登入");
    expect(shortSync(status({ papers: papers({ failed: 1, problem: "server" }) }))).toBe("PDF 未同步完");
    expect(shortSync(status({ papers: papers({ downloaded: 1 }) }))).toBe("已同步");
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
