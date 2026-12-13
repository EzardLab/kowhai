import { openReader, zoteroReaderPage, type ReaderAnnotation } from "@kowhai/reader-bridge";
import { useState, type ChangeEvent, type SyntheticEvent } from "react";

interface OpenedPdf {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly openedAt: number;
}

function describe(annotation: ReaderAnnotation): string {
  const quote = annotation.text === undefined ? "" : `: ${annotation.text}`;
  return `${annotation.type} on page ${annotation.pageLabel}${quote}`;
}

export function ReaderPane() {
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
        authorName: "Kowhai",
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

  return (
    <section className="reader-pane">
      <div className="reader-bar">
        <label>
          Open a PDF <input data-testid="open-pdf" type="file" accept="application/pdf,.pdf" onChange={choosePdf} />
        </label>
        {pdf === null ? null : <span data-testid="open-pdf-name">{pdf.name}</span>}
        {error === null ? null : (
          <span data-testid="reader-error" role="alert">
            {error}
          </span>
        )}
      </div>
      {pdf === null ? null : (
        <div className="reader-body">
          <iframe
            key={`${pdf.name}-${pdf.openedAt}`}
            data-testid="reader-frame"
            title="PDF reader"
            src={zoteroReaderPage}
            onLoad={startReader}
          />
          <aside>
            <h2>Annotations from the reader</h2>
            <ul data-testid="annotation-events">
              {[...annotations.values()].map((annotation) => (
                <li key={annotation.id} data-testid="annotation-event">
                  {describe(annotation)}
                </li>
              ))}
            </ul>
          </aside>
        </div>
      )}
    </section>
  );
}
