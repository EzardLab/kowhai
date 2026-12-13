import type { SyncStatus } from "../../shared/bridge";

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
