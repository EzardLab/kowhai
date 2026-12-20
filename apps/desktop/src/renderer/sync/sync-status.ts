import type { PaperSyncSummary, SyncMode, SyncOverview, SyncProblemKind, SyncStatus } from "../../shared/bridge";

type NamedProblem = Exclude<SyncProblemKind, "other">;

const problemText: Readonly<Record<NamedProblem, string>> = {
  offline: "連不上 Google Drive，請檢查網路",
  "sign-in": "Google 登入已失效，請重新登入",
  "drive-full": "Google Drive 空間已滿，請先清出空間",
  "cloud-token": "Kowhai 雲端不接受這個同步金鑰，請檢查 KOWHAI_SYNC_TOKEN",
  "cloud-full": "Kowhai 雲端已滿（空間或這個月的寫入次數用完了）",
  "rate-limited": "Google Drive 暫時限制同步次數",
  server: "Google Drive 暫時出錯",
};

const cloudProblemText: Readonly<Partial<Record<NamedProblem, string>>> = {
  offline: "連不上 Kowhai 雲端，請檢查網路",
  "rate-limited": "Kowhai 雲端暫時限制同步次數",
  server: "Kowhai 雲端暫時出錯",
};

const remoteText: Readonly<Record<SyncMode, string>> = {
  off: "",
  drive: "同步到 Google Drive",
  folder: "同步到測試資料夾",
  cloud: "同步到 Kowhai 雲端（開發測試用）",
};

function textOf(problem: NamedProblem, mode: SyncMode): string {
  return (mode === "cloud" ? cloudProblemText[problem] : undefined) ?? problemText[problem];
}

function failedText(status: SyncStatus): string {
  const problem = status.problem ?? "other";
  if (problem === "other") {
    return `同步失敗：${status.message}`;
  }
  const waitsForPerson = problem === "sign-in" || problem === "cloud-token";
  return waitsForPerson ? textOf(problem, status.mode) : `${textOf(problem, status.mode)}，稍後會自動再試`;
}

function paperLines(papers: PaperSyncSummary | null, mode: SyncMode): string[] {
  if (papers === null) {
    return [];
  }
  const lines: string[] = [];
  if (papers.downloaded > 0) {
    lines.push(`收到 ${String(papers.downloaded)} 個 PDF`);
  }
  if (papers.uploaded > 0) {
    lines.push(`上傳 ${String(papers.uploaded)} 個 PDF`);
  }
  if (papers.problem !== null) {
    const which = papers.failed > 0 ? ` ${String(papers.failed)} 個` : "";
    const reason = papers.problem === "other" ? "" : `：${textOf(papers.problem, mode)}`;
    lines.push(`有${which} PDF 沒有同步${reason}，稍後會再試`);
  }
  if (papers.notUploadedYet > 0) {
    lines.push(`${String(papers.notUploadedYet)} 篇論文的 PDF 還沒傳到雲端，要等有這個檔案的電腦開著 Kowhai 同步`);
  }
  if (papers.damaged > 0) {
    lines.push(`${String(papers.damaged)} 個 PDF 檔案內容不對，沒有同步`);
  }
  return lines;
}

function folderLines(waiting: number): string[] {
  return waiting > 0 ? [`還有 ${String(waiting)} 個檔案等著放進 Drive 資料夾，下次同步會接著放`] : [];
}

function neverText(mode: SyncMode): string {
  if (mode === "drive") {
    return "已登入 Google Drive，還沒同步過";
  }
  return mode === "cloud" ? "使用 Kowhai 雲端，還沒同步過" : "還沒同步過";
}

function shortFailure(problem: SyncProblemKind | null): string {
  switch (problem) {
    case "offline":
      return "離線";
    case "sign-in":
      return "需要重新登入";
    case "cloud-token":
      return "金鑰無效";
    default:
      return "同步失敗";
  }
}

export function describeRemote(status: SyncStatus | null): string {
  return status === null ? "" : remoteText[status.mode];
}

export function describeSync(status: SyncStatus | null): string {
  if (status === null) {
    return "載入中";
  }
  if (status.mode === "off") {
    return "同步已關閉";
  }
  switch (status.state) {
    case "never":
      return neverText(status.mode);
    case "syncing":
      return status.uploading === null ? "同步中" : `同步中，上傳 ${String(status.uploading.done)}／共 ${String(status.uploading.total)} 個 PDF`;
    case "ok":
      return ["已同步", ...paperLines(status.papers, status.mode), ...folderLines(status.foldersWaiting)].join("，");
    case "failed":
      return failedText(status);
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
      return status.uploading === null ? "同步中" : `上傳 ${String(status.uploading.done)}/${String(status.uploading.total)}`;
    case "ok":
      return status.papers?.problem == null ? "已同步" : "PDF 未同步完";
    case "failed":
      return shortFailure(status.problem);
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
