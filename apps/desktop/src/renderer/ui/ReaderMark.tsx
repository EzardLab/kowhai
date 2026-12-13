import { classes } from "./classes";

export type Reader = "person" | "agent";

export interface ReaderMarkProps {
  readonly reader: Reader;
  readonly label?: string;
}

export function ReaderMark({ reader, label }: ReaderMarkProps) {
  return (
    <span className={classes("k-reader-mark", `k-reader-mark-${reader}`)}>
      <span className="k-reader-mark-dot" aria-hidden="true" />
      {label === undefined ? null : <span className="k-reader-mark-label">{label}</span>}
    </span>
  );
}
