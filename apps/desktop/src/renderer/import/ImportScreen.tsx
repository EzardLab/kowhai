import { useState, type ChangeEvent, type SubmitEvent } from "react";
import type { ImportReport } from "../../shared/import-api";
import { Button, TextField } from "../ui";
import { askedImport } from "./import-focus";
import { describeImport } from "./import-summary";

function ReportList(props: { readonly testId: string; readonly title: string; readonly lines: readonly string[] }) {
  if (props.lines.length === 0) {
    return null;
  }
  return (
    <div className="import-list" data-testid={props.testId}>
      <span className="text-label">{props.title}</span>
      <ul>
        {props.lines.map((line, index) => (
          <li key={`${String(index)}-${line}`}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

export function ImportScreen({ onOpenLibrary }: { readonly onOpenLibrary: () => void }) {
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [identifiers, setIdentifiers] = useState("");
  const [asked] = useState(() => askedImport.pending()?.field ?? null);

  const run = (work: () => Promise<ImportReport>): void => {
    setBusy(true);
    setError(null);
    work()
      .then(setReport)
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const onFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (file === undefined) {
      return;
    }
    run(async () => {
      const text = await file.text();
      const path = window.kowhai.importer.pathOf(file);
      input.value = "";
      return window.kowhai.importer.exportFile(path === "" ? { fileName: file.name, text } : { fileName: file.name, text, path });
    });
  };

  const onPdf = (event: ChangeEvent<HTMLInputElement>): void => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (file === undefined) {
      return;
    }
    run(async () => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      input.value = "";
      return window.kowhai.importer.pdf({ fileName: file.name, bytes });
    });
  };

  const onLookup = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    run(() => window.kowhai.importer.identifiers(identifiers));
  };

  return (
    <section className="screen import-screen" aria-label="匯入" data-testid="import-screen">
      <div className="screen-head">
        <h1 className="text-title">匯入</h1>
        <p className="import-muted">從 Zotero 匯出的檔案或 PDF 加入論文，或貼上 DOI、arXiv 編號。已在書庫的論文不會重複加入。</p>
      </div>
      <div className="import-card">
        <span className="text-label">Zotero 匯出檔</span>
        <p className="import-muted">在 Zotero 選「檔案 › 匯出文獻庫」。要保留資料夾，格式選 Zotero RDF；要連 PDF 一起帶進來，再勾「匯出檔案」，然後選匯出資料夾裡的 .rdf 檔。CSL JSON 和 BibTeX 只帶論文。</p>
        <input
          type="file"
          accept=".json,.bib,.bibtex,.rdf,application/json,application/rdf+xml"
          data-testid="import-file"
          disabled={busy}
          autoFocus={asked === "zotero"}
          onFocus={askedImport.drop}
          onChange={onFile}
        />
      </div>
      <div className="import-card">
        <span className="text-label">PDF</span>
        <p className="import-muted">從 PDF 前兩頁找出 DOI 或 arXiv 編號，查到資料後加入書庫。找不到時，請在下方貼上 DOI。</p>
        <input type="file" accept=".pdf,application/pdf" data-testid="import-pdf" disabled={busy} onChange={onPdf} />
      </div>
      <form className="import-card" onSubmit={onLookup}>
        <TextField
          label="DOI 或 arXiv 編號"
          hint="可以一次貼上多個，例如 10.1038/nature14539 arXiv:1706.03762"
          data-testid="import-identifiers"
          value={identifiers}
          disabled={busy}
          autoFocus={asked === "identifiers"}
          onFocus={askedImport.drop}
          onChange={(event) => {
            setIdentifiers(event.target.value);
          }}
        />
        <div className="import-row">
          <Button type="submit" variant="primary" data-testid="import-lookup" disabled={busy || identifiers.trim() === ""}>
            查詢並加入
          </Button>
        </div>
      </form>
      {error === null ? null : (
        <p className="import-card import-error" role="alert" data-testid="import-error">
          {error}
        </p>
      )}
      {report === null ? null : (
        <div className="import-card" data-testid="import-report">
          <div className="import-row">
            <span data-testid="import-summary">{describeImport(report)}</span>
            {report.added.length === 0 && (report.folders ?? []).length === 0 && (report.pdfs?.added ?? 0) === 0 ? null : (
              <Button size="sm" className="import-open" data-testid="import-open-library" onClick={onOpenLibrary}>
                看書庫
              </Button>
            )}
          </div>
          <ReportList testId="import-added" title="已加入" lines={report.added} />
          <ReportList testId="import-repeated" title="已在書庫" lines={report.repeated} />
          <ReportList testId="import-folders" title="資料夾" lines={report.folders ?? []} />
          <ReportList
            testId="import-problems"
            title="無法讀取"
            lines={report.problems.map((problem) => `${problem.where}：${problem.message}`)}
          />
        </div>
      )}
    </section>
  );
}
