import { railIcons, type RailEntry, type RailGroups } from "./rail";

export interface RailState {
  readonly tip?: string;
  readonly dot?: string;
  readonly count?: number;
}

function RailIcon({ path }: { readonly path: string }) {
  return (
    <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

function RailButton({
  entry,
  active,
  state,
  onPress,
}: {
  readonly entry: RailEntry;
  readonly active: boolean;
  readonly state: RailState | undefined;
  readonly onPress: (id: string) => void;
}) {
  const tip = state?.tip ?? entry.tip;
  return (
    <button
      type="button"
      className={active ? "rail-button rail-button-active" : "rail-button"}
      aria-label={entry.label}
      aria-current={active ? "page" : undefined}
      aria-description={tip}
      data-testid={`nav-${entry.id}`}
      onClick={() => {
        onPress(entry.id);
      }}
    >
      <RailIcon path={entry.icon} />
      {state?.dot === undefined ? null : <span className="rail-dot" data-state={state.dot} aria-hidden="true" />}
      {state?.count === undefined ? null : (
        <span className="rail-count" data-testid={`nav-count-${entry.id}`} aria-hidden="true">
          {state.count > 99 ? "99+" : state.count}
        </span>
      )}
      <span className="rail-tip" aria-hidden="true">
        <span className="rail-tip-label">{entry.label}</span>
        {tip === undefined ? null : <span className="rail-tip-detail">{tip}</span>}
      </span>
    </button>
  );
}

export function AppRail({
  groups,
  activeId,
  states,
  hidden,
  onPress,
  onHelp,
}: {
  readonly groups: RailGroups;
  readonly activeId: string;
  readonly states: Readonly<Record<string, RailState>>;
  readonly hidden: boolean;
  readonly onPress: (id: string) => void;
  readonly onHelp?: () => void;
}) {
  const buttons = (entries: readonly RailEntry[]) =>
    entries.map((entry) => <RailButton key={entry.id} entry={entry} active={entry.id === activeId} state={states[entry.id]} onPress={onPress} />);
  return (
    <nav className="app-rail" aria-label="主要" data-testid="app-nav" hidden={hidden}>
      {buttons(groups.main)}
      {groups.paused.length === 0 ? null : (
        <>
          <span className="rail-divider" role="separator" />
          <div className="rail-paused" data-testid="rail-paused">
            {buttons(groups.paused)}
          </div>
        </>
      )}
      <div className="rail-end">
        {onHelp === undefined ? null : (
          <button type="button" className="rail-button" aria-label="快捷鍵" aria-description="按 ? 也可以打開" aria-haspopup="dialog" data-testid="nav-shortcuts" onClick={onHelp}>
            <RailIcon path={railIcons.help} />
            <span className="rail-tip" aria-hidden="true">
              <span className="rail-tip-label">快捷鍵</span>
              <span className="rail-tip-detail">按 ? 也可以打開</span>
            </span>
          </button>
        )}
        {buttons(groups.end)}
      </div>
    </nav>
  );
}
