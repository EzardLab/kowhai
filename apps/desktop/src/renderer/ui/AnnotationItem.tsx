import type { ReactNode } from "react";
import type { AnnotationColor } from "../design/tokens";
import { classes } from "./classes";
import { ReaderMark, type Reader } from "./ReaderMark";

export interface AnnotationItemProps {
  readonly color: AnnotationColor;
  readonly reader: Reader;
  readonly author: string;
  readonly page: string;
  readonly quote: string;
  readonly note?: string;
  readonly pending?: boolean;
  readonly status?: ReactNode;
}

export function AnnotationItem({ color, reader, author, page, quote, note, pending = false, status }: AnnotationItemProps) {
  return (
    <article className={classes("k-annotation", `k-annotation-${reader}`, pending && "k-annotation-pending")} data-reader={reader}>
      <header className="k-annotation-head">
        <ReaderMark reader={reader} label={author} />
        <span className="k-annotation-page">{page}</span>
        {status ?? null}
      </header>
      <blockquote className="k-annotation-quote">
        <mark className={classes("k-highlight", `k-highlight-${color}`)}>{quote}</mark>
      </blockquote>
      {note === undefined ? null : <p className="k-annotation-note">{note}</p>}
    </article>
  );
}
