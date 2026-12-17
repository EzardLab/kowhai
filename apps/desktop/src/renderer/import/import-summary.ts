import type { ImportReport } from "../../shared/import-api";

export function describeImport(report: ImportReport): string {
  const parts = [`新增 ${String(report.added.length)} 篇`];
  if (report.repeated.length > 0) {
    parts.push(`${String(report.repeated.length)} 篇已在書庫`);
  }
  if (report.folders !== undefined && report.folders.length > 0) {
    parts.push(`放進 ${String(report.folders.length)} 個資料夾`);
  }
  if (report.pdfs !== undefined && report.pdfs.added > 0) {
    parts.push(`帶進 ${String(report.pdfs.added)} 個 PDF`);
  }
  if (report.problems.length > 0) {
    parts.push(`${String(report.problems.length)} 筆無法讀取`);
  }
  return parts.join("，");
}
