import { parseZoteroExport, planImport } from "@kowhai/importer";

export function importCheck(text: string, fileName: string): string {
  const result = parseZoteroExport(text, fileName);
  if (!result.ok) {
    return `${fileName}: ${result.message}`;
  }
  const plan = planImport([], result.papers);
  const withDoi = result.papers.filter((paper) => paper.doi !== undefined).length;
  const withArxiv = result.papers.filter((paper) => paper.arxivId !== undefined).length;
  const withNeither = result.papers.filter((paper) => paper.doi === undefined && paper.arxivId === undefined).length;
  const lines = [
    `${fileName}: ${result.format === "bibtex" ? "BibTeX" : "CSL JSON"}`,
    `papers read: ${String(result.papers.length)}`,
    `with a DOI: ${String(withDoi)}`,
    `with an arXiv id: ${String(withArxiv)}`,
    `matched by title and year only: ${String(withNeither)}`,
    `would be added: ${String(plan.add.length)}`,
    `repeated in the file: ${String(plan.duplicates.length)}`,
    `could not be read: ${String(result.problems.length)}`,
  ];
  for (const problem of result.problems) {
    lines.push(`  ${problem.where}: ${problem.message.split("\n")[0]?.trim() ?? ""}`);
  }
  for (const duplicate of plan.duplicates) {
    const title = duplicate.paper.csl["title"];
    lines.push(`  repeated: ${typeof title === "string" ? title : "untitled"} (${duplicate.key})`);
  }
  return lines.join("\n");
}
