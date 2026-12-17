export function NavItem(props: {
  readonly testId: string;
  readonly active: boolean;
  readonly label: string;
  readonly detail?: string;
  readonly onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={props.active ? "nav-item nav-item-active" : "nav-item"}
      aria-current={props.active ? "page" : undefined}
      data-testid={props.testId}
      onClick={props.onSelect}
    >
      <span className="nav-item-label">{props.label}</span>
      {props.detail === undefined ? null : <span className="nav-item-detail">{props.detail}</span>}
    </button>
  );
}
