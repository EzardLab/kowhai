import type { ImportReport } from "../../shared/import-api";

export function describeImport(report: ImportReport): string {
  const parts = [`新增 ${String(report.added.length)} 篇`];
  if (report.repeated.length > 0) {
    parts.push(`${String(report.repeated.length)} 篇已在書庫`);
  }
  if (report.problems.length > 0) {
    parts.push(`${String(report.problems.length)} 筆無法讀取`);
  }
  return parts.join("，");
}
