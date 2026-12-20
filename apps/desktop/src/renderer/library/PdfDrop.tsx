import { useState } from "react";
import type { LibraryCollectionRecord } from "../../shared/bridge";
import { useFileDrop } from "../hooks/use-file-drop";
import { Icon, IconButton } from "../ui";
import { dropProgress, failedLine, filedLine, isDone, overlayText, reportLine, skippedMessage, splitDrop, waitingLine, type DropLine } from "./drop-pdfs";
import { folderLabel } from "./folder-actions";
import "./pdf-drop.css";

export interface PdfDropProps {
  readonly enabled: boolean;
  readonly collections: readonly LibraryCollectionRecord[];
}

interface DropFolder {
  readonly id: string;
  readonly name: string;
}

function folderAt(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) {
    return null;
  }
  return target.closest<HTMLElement>('[data-testid="nav-collection-row"]')?.dataset["collectionId"] ?? null;
}

export function PdfDrop({ enabled, collections }: PdfDropProps) {
  const [lines, setLines] = useState<readonly DropLine[]>([]);
  const [skipped, setSkipped] = useState<string | null>(null);

  const folderOf = (id: string | null): DropFolder | null =>
    id !== null && collections.some((found) => found.id === id) ? { id, name: folderLabel(collections, id) } : null;

  const update = (line: DropLine): void => {
    setLines((current) => current.map((each) => (each.id === line.id ? line : each)));
  };

  const addOne = async (file: File, line: DropLine, folder: DropFolder | null, batch: string): Promise<void> => {
    update({ ...line, state: "adding", detail: "讀取 PDF、查 DOI 中…" });
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const report = await window.kowhai.importer.pdf({ fileName: file.name, bytes, orFileName: true, batch });
      const done = reportLine(line, report);
      const paperIds = report.paperIds ?? [];
      if (folder === null || done.state === "failed" || paperIds.length === 0) {
        update(done);
        return;
      }
      update(filedLine(done, folder.name, await window.kowhai.library.changeCollection({ kind: "add", id: folder.id, paperIds, batch })));
    } catch (error) {
      update(failedLine(line, error));
    }
  };

  const take = (files: readonly File[], place: string | null): void => {
    const { pdfs, skipped: others } = splitDrop(files);
    setSkipped(skippedMessage(others));
    if (pdfs.length === 0) {
      return;
    }
    const folder = folderOf(place);
    const fresh = pdfs.map((file) => ({ file, line: waitingLine(crypto.randomUUID(), file.name) }));
    setLines((current) => [...(current.every(isDone) ? [] : current), ...fresh.map((each) => each.line)]);
    const batch = crypto.randomUUID();
    void (async () => {
      for (const { file, line } of fresh) {
        await addOne(file, line, folder, batch);
      }
    })();
  };

  const over = useFileDrop(enabled, folderAt, take);
  const running = !lines.every(isDone);
  const target = over === null ? null : folderOf(over.place);

  return (
    <>
      {over === null ? null : (
        <div className="pdf-drop-overlay" aria-hidden="true" data-testid="pdf-drop-overlay" data-folder-id={target?.id ?? ""}>
          <div className="pdf-drop-card">
            <Icon name={target === null ? "plus" : "folder"} size={20} />
            <p className="text-heading pdf-drop-title" data-testid="pdf-drop-overlay-text">
              {overlayText(target?.name ?? null)}
            </p>
            <p className="text-small pdf-drop-hint">一次可以放好幾個 PDF；其他檔案會略過。放到左邊的資料夾上，論文會一起放進那個資料夾。</p>
          </div>
        </div>
      )}
      {lines.length === 0 && skipped === null ? null : (
        <section className="pdf-drop-report" aria-label="拖進來的 PDF" data-testid="pdf-drop-report" data-running={running}>
          <div className="pdf-drop-report-head">
            <p className="text-body-strong pdf-drop-progress" role="status" data-testid="pdf-drop-progress">
              {dropProgress(lines)}
            </p>
            {running ? null : (
              <IconButton
                icon="close"
                label="關閉"
                data-testid="pdf-drop-close"
                onClick={() => {
                  setLines([]);
                  setSkipped(null);
                }}
              />
            )}
          </div>
          {skipped === null ? null : (
            <p className="text-small pdf-drop-skipped" data-testid="pdf-drop-skipped">
              {skipped}
            </p>
          )}
          {lines.length === 0 ? null : (
            <ul className="pdf-drop-list">
              {lines.map((line) => (
                <li key={line.id} className="pdf-drop-item" data-testid="pdf-drop-item" data-state={line.state}>
                  <span className="text-mono pdf-drop-name">{line.name}</span>
                  <span className="text-small pdf-drop-detail">{line.detail}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
