import type { ComparisonExportFormat, ComparisonTable } from "../shared/comparisons";

function answerText(table: ComparisonTable, paperId: string, questionId: string): string {
  const answer = table.answers.find((cell) => cell.paperId === paperId && cell.questionId === questionId);
  return answer === undefined ? "" : `${answer.text}（第 ${String(answer.page)} 頁）`;
}

function grid(table: ComparisonTable): string[][] {
  return [
    ["論文", ...table.columns.map((column) => column.text)],
    ...table.rows.map((row) => [row.title, ...table.columns.map((column) => answerText(table, row.paperId, column.id))]),
  ];
}

const formulaStarts: readonly string[] = ["=", "+", "-", "@", "\t", "\r"];

function csvField(value: string): string {
  const safe = formulaStarts.some((start) => value.startsWith(start)) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function comparisonCsv(table: ComparisonTable): string {
  return `\uFEFF${grid(table)
    .map((line) => line.map(csvField).join(","))
    .join("\r\n")}\r\n`;
}

function markdownField(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("|", "\\|").replaceAll(/\r?\n/g, "<br>");
}

export function comparisonMarkdown(table: ComparisonTable): string {
  const [head = [], ...body] = grid(table);
  const line = (cells: readonly string[]) => `| ${cells.map(markdownField).join(" | ")} |`;
  return [`# ${table.name}`, "", line(head), `| ${head.map(() => "---").join(" | ")} |`, ...body.map(line), ""].join("\n");
}

const extensions: Readonly<Record<ComparisonExportFormat, string>> = { csv: "csv", markdown: "md" };

const longestBaseName = 100;

export function comparisonFileName(name: string, format: ComparisonExportFormat): string {
  const safe = [...name]
    .map((character) => (character.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(character) ? "-" : character))
    .join("")
    .trim()
    .slice(0, longestBaseName)
    .trim();
  return `${safe === "" ? "比較表" : safe}.${extensions[format]}`;
}

export function comparisonText(table: ComparisonTable, format: ComparisonExportFormat): string {
  return format === "csv" ? comparisonCsv(table) : comparisonMarkdown(table);
}
