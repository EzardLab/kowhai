import { openReader, zoteroReaderPage, type ReaderAnnotation } from "@kowhai/reader-bridge";
import { useState, type ChangeEvent, type SyntheticEvent } from "react";
import { annotationColorFor, describeAnnotation } from "../shell/annotation-view";
import { EmptyState } from "../shell/EmptyState";
import { AnnotationItem } from "../ui";

interface OpenedPdf {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly openedAt: number;
}

export interface ReaderScreenProps {
  readonly hidden: boolean;
  readonly authorName: string;
  readonly onOpened: (name: string) => void;
}

const pickerId = "open-pdf";

function PdfPicker({ label, primary }: { readonly label: string; readonly primary: boolean }) {
  return (
    <label htmlFor={pickerId} className={`k-button k-button-${primary ? "primary" : "secondary"} k-button-sm reader-pick`}>
      {label}
    </label>
  );
}

function AnnotationList({ annotations, authorName }: { readonly annotations: readonly ReaderAnnotation[]; readonly authorName: string }) {
  if (annotations.length === 0) {
    return <p className="panel-empty">在左邊的論文上選取文字，就會在這裡出現標註。</p>;
  }
  return (
    <ul className="annotation-list" data-testid="annotation-events">
      {annotations.map((annotation) => {
        const view = describeAnnotation(annotation);
        return (
          <li key={annotation.id} data-testid="annotation-event" data-type={annotation.type} data-page={annotation.pageLabel}>
            <AnnotationItem
              color={annotationColorFor(annotation.color)}
              reader="person"
              author={annotation.authorName ?? authorName}
              page={`${view.kind} · ${view.page}`}
              quote={view.quote}
              {...(annotation.comment === "" ? {} : { note: annotation.comment })}
            />
          </li>
        );
      })}
    </ul>
  );
}

export function ReaderScreen({ hidden, authorName, onOpened }: ReaderScreenProps) {
  const [pdf, setPdf] = useState<OpenedPdf | null>(null);
  const [annotations, setAnnotations] = useState<ReadonlyMap<string, ReaderAnnotation>>(new Map());
  const [error, setError] = useState<string | null>(null);

  const choosePdf = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file === undefined) {
      return;
    }
    file
      .arrayBuffer()
      .then((buffer) => {
        setAnnotations(new Map());
        setError(null);
        setPdf({ name: file.name, bytes: new Uint8Array(buffer), openedAt: event.timeStamp });
        onOpened(file.name);
      })
      .catch((reason: unknown) => {
        setError(String(reason));
      });
  };

  const startReader = (event: SyntheticEvent<HTMLIFrameElement>) => {
    if (pdf === null) {
      return;
    }
    try {
      openReader(event.currentTarget, {
        pdf: pdf.bytes,
        authorName,
        annotations: [],
        onAnnotationsSaved: (saved) => {
          setAnnotations((current) => new Map([...current, ...saved.map((each) => [each.id, each] as const)]));
        },
        onAnnotationsDeleted: (ids) => {
          setAnnotations((current) => new Map([...current].filter(([id]) => !ids.includes(id))));
        },
        onError: (reason) => {
          setError(String(reason));
        },
      });
    } catch (reason) {
      setError(String(reason));
    }
  };

  const list = [...annotations.values()];

  return (
    <section className="screen reader-screen" hidden={hidden} aria-label="閱讀器" data-testid="reader-screen">
      <div className="reader-bar">
        <input
          id={pickerId}
          className="visually-hidden"
          data-testid="open-pdf"
          type="file"
          accept="application/pdf,.pdf"
          onChange={choosePdf}
        />
        <PdfPicker label={pdf === null ? "開啟 PDF" : "開啟其他 PDF"} primary={false} />
        {pdf === null ? (
          <span className="reader-bar-hint">還沒有開啟論文</span>
        ) : (
          <span className="reader-bar-name" data-testid="open-pdf-name">
            {pdf.name}
          </span>
        )}
        {error === null ? null : (
          <span className="reader-error" data-testid="reader-error" role="alert">
            {error}
          </span>
        )}
      </div>
      {pdf === null ? (
        <div className="reader-empty">
          <EmptyState title="選一個 PDF 開始讀" testId="reader-empty" actions={<PdfPicker label="選擇 PDF" primary />}>
            PDF 會在 zotero/reader 裡打開。你畫的螢光標記和底線會列在右邊。
          </EmptyState>
        </div>
      ) : (
        <div className="reader-body">
          <iframe
            key={`${pdf.name}-${pdf.openedAt}`}
            data-testid="reader-frame"
            title="PDF 閱讀器"
            src={zoteroReaderPage}
            onLoad={startReader}
          />
          <aside className="panel" aria-label="標註">
            <div className="panel-head">
              <span className="text-label">標註 · {list.length}</span>
            </div>
            <div className="panel-body">
              <AnnotationList annotations={list} authorName={authorName} />
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
