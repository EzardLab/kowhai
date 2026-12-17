import { classes } from "./classes";
import { ReaderMark } from "./ReaderMark";
import { Tag } from "./Tag";

export interface PaperRowProps {
  readonly title: string;
  readonly authors: string;
  readonly venue?: string;
  readonly year?: number;
  readonly tags?: readonly string[];
  readonly personCount: number;
  readonly agentCount: number;
  readonly pendingCount?: number;
  readonly pendingLabel?: (count: number) => string;
  readonly selected?: boolean;
  readonly onSelect?: () => void;
  readonly paperId?: string;
}

const defaultPendingLabel = (count: number) => `${count} to confirm`;

export function PaperRow({
  title,
  authors,
  venue,
  year,
  tags = [],
  personCount,
  agentCount,
  pendingCount = 0,
  pendingLabel = defaultPendingLabel,
  selected = false,
  onSelect,
  paperId,
}: PaperRowProps) {
  const source = [venue, year === undefined ? undefined : String(year)].filter((part) => part !== undefined).join(" · ");
  return (
    <button
      type="button"
      className={classes("k-paper-row", selected && "k-paper-row-selected")}
      aria-pressed={selected}
      onClick={onSelect}
      {...(paperId === undefined ? {} : { "data-paper-id": paperId, draggable: true })}
    >
      <span className="k-paper-row-title">{title}</span>
      <span className="k-paper-row-meta">
        {authors}
        {source.length > 0 ? ` · ${source}` : ""}
      </span>
      <span className="k-paper-row-foot">
        {tags.map((tag) => (
          <Tag key={tag}>{tag}</Tag>
        ))}
        <span className="k-paper-row-counts">
          <ReaderMark reader="person" label={String(personCount)} />
          <ReaderMark reader="agent" label={String(agentCount)} />
          {pendingCount > 0 ? <span className="k-paper-row-pending">{pendingLabel(pendingCount)}</span> : null}
        </span>
      </span>
    </button>
  );
}
