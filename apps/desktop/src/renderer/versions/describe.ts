import type { ExportOutcome, RestoreOutcome, VersionCounts, VersionReason, VersionSummary } from "../../shared/versions";

const reasonNames: Readonly<Record<VersionReason, string>> = {
  manual: "手動儲存",
  auto: "自動儲存",
  "before-restore": "回復前的備份",
};

export function reasonName(reason: VersionReason): string {
  return reasonNames[reason];
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function versionTime(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return createdAt;
  }
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function countsText(counts: VersionCounts): string {
  return `${counts.papers} 篇論文 · ${counts.annotations} 個標註 · ${counts.verifiedClaims} 條已確認重點 · ${counts.notes} 份筆記`;
}

export function versionTitle(version: VersionSummary): string {
  return version.label ?? reasonName(version.reason);
}

export function restoreText(outcome: RestoreOutcome, versions: readonly VersionSummary[]): string {
  if (!outcome.ok) {
    return `沒有回復：${outcome.message}`;
  }
  const restored = versions.find((version) => version.id === outcome.restored);
  const backup = "回復前的書庫存成「回復前的備份」。";
  if (restored === undefined) {
    return `已回到這一版。${backup}`;
  }
  return `已回到 ${versionTime(restored.createdAt)} 的版本，書庫現在有 ${restored.counts.papers} 篇論文。${backup}`;
}

export function exportText(outcome: ExportOutcome): string | null {
  if (!outcome.ok) {
    return outcome.cancelled ? null : `沒有匯出：${outcome.message}`;
  }
  const change = outcome.committed ? "並記錄成新的一版" : "內容和上次匯出相同";
  return `已匯出 ${outcome.papers} 篇論文（${outcome.files} 個檔案）到 ${outcome.folder}，${change}。`;
}
