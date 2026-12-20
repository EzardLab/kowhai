export type ImportField = "zotero" | "identifiers";

export type FirstRunGoal = { readonly kind: "open-pdf" } | { readonly kind: "import"; readonly field: ImportField };

export interface FirstRunStep {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly goal: FirstRunGoal;
}

export const firstRunSteps: readonly FirstRunStep[] = [
  {
    id: "zotero",
    title: "匯入 Zotero",
    detail: "把 Zotero 匯出的文獻庫帶進來，連資料夾和 PDF 一起。",
    goal: { kind: "import", field: "zotero" },
  },
  {
    id: "open-pdf",
    title: "開啟 PDF",
    detail: "先開一個 PDF 來讀和標註。",
    goal: { kind: "open-pdf" },
  },
  {
    id: "identifier",
    title: "用 DOI 或 arXiv 加入",
    detail: "貼上 DOI 或 arXiv 編號，查到資料後加入書庫。",
    goal: { kind: "import", field: "identifiers" },
  },
];

export const firstRunAiLine = "Kowhai 可以請 AI 讀論文、擷取論點和找相關論文。AI 給的論點都先標成「待確認」，要等你確認後才算數。";

export function shownFirstRunSteps(canImport: boolean): readonly FirstRunStep[] {
  return canImport ? firstRunSteps : firstRunSteps.filter((step) => step.goal.kind !== "import");
}
