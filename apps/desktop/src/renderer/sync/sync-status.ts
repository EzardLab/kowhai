import type { SyncOverview, SyncStatus } from "../../shared/bridge";

export function describeSync(status: SyncStatus | null): string {
  if (status === null) {
    return "載入中";
  }
  if (status.mode === "off") {
    return "同步已關閉";
  }
  switch (status.state) {
    case "never":
      return status.mode === "drive" ? "已登入 Google Drive，還沒同步過" : "還沒同步過";
    case "syncing":
      return "同步中";
    case "ok":
      return status.message;
    case "failed":
      return `同步失敗：${status.message}`;
  }
}

export function shortSync(status: SyncStatus | null): string {
  if (status === null) {
    return "載入中";
  }
  if (status.mode === "off") {
    return "同步已關閉";
  }
  switch (status.state) {
    case "never":
      return "還沒同步";
    case "syncing":
      return "同步中";
    case "ok":
      return "已同步";
    case "failed":
      return "同步失敗";
  }
}

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

function ago(ms: number): string {
  if (ms < minute) {
    return "剛剛";
  }
  if (ms < hour) {
    return `${String(Math.floor(ms / minute))} 分鐘前`;
  }
  if (ms < day) {
    return `${String(Math.floor(ms / hour))} 小時前`;
  }
  return `${String(Math.floor(ms / day))} 天前`;
}

function within(ms: number): string {
  return ms < minute ? "一分鐘內" : `約 ${String(Math.round(ms / minute))} 分鐘後`;
}

export function describeSchedule(overview: SyncOverview | null, now: number): readonly string[] {
  if (overview === null || overview.status.mode === "off") {
    return [];
  }
  const lines = [overview.lastSyncedAt === null ? "還沒有成功同步過" : `上次同步：${ago(Math.max(0, now - overview.lastSyncedAt))}`];
  if (!overview.autoSync) {
    lines.push("自動同步已關閉，按「立即同步」才會同步");
  } else if (overview.nextSyncAt !== null) {
    const wait = within(Math.max(0, overview.nextSyncAt - now));
    lines.push(overview.failuresInARow > 0 ? `連續失敗 ${String(overview.failuresInARow)} 次，${wait}再試` : `下次同步：${wait}`);
  }
  return lines;
}
