import { Fragment, useRef, type KeyboardEvent } from "react";
import { enabledMenuItems, usePopupMenu } from "../hooks/use-popup-menu";
import { classes } from "../ui/classes";

export interface PopupMenuItem {
  readonly id: string;
  readonly label: string;
  readonly depth?: number;
  readonly checked?: boolean;
  readonly disabled?: boolean;
  readonly danger?: boolean;
  readonly section?: string;
  readonly onSelect: () => void;
}

export interface PopupMenuProps {
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly items: readonly PopupMenuItem[];
  readonly testId: string;
  readonly onClose: () => void;
}

const menuWidth = 260;
const edge = 8;
const itemHeight = 30;
const headingHeight = 28;

export function PopupMenu({ label, x, y, items, testId, onClose }: PopupMenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  usePopupMenu(menu, onClose);

  const move = (event: KeyboardEvent<HTMLDivElement>): void => {
    const found = enabledMenuItems(menu.current);
    const at = found.findIndex((item) => item === document.activeElement);
    const go = (index: number): void => {
      event.preventDefault();
      found[(index + found.length) % found.length]?.focus();
    };
    switch (event.key) {
      case "Escape":
      case "Tab":
        event.preventDefault();
        onClose();
        return;
      case "ArrowDown":
        go(at + 1);
        return;
      case "ArrowUp":
        go(at - 1);
        return;
      case "Home":
        go(0);
        return;
      case "End":
        go(found.length - 1);
        return;
      default:
        return;
    }
  };

  const left = Math.max(edge, Math.min(x, window.innerWidth - menuWidth - edge));
  const sections = items.filter((item, index) => item.section !== undefined && item.section !== items[index - 1]?.section).length;
  const height = Math.min(items.length * itemHeight + sections * headingHeight + 2 * edge, window.innerHeight - 2 * edge);
  const top = Math.max(edge, Math.min(y, window.innerHeight - edge - height));

  return (
    <div
      ref={menu}
      className="popup-menu"
      role="menu"
      tabIndex={-1}
      aria-label={label}
      data-testid={testId}
      style={{
        left,
        top,
        width: menuWidth,
        maxHeight: `calc(100vh - ${String(top + edge)}px)`,
      }}
      onKeyDown={move}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
    >
      {items.map((item, index) => (
        <Fragment key={item.id}>
          {item.section !== undefined && item.section !== items[index - 1]?.section ? (
            <div className="popup-menu-heading" role="presentation">
              {item.section}
            </div>
          ) : null}
          <button
            type="button"
            role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            {...(item.checked === undefined ? {} : { "aria-checked": item.checked })}
            className={classes("popup-menu-item", item.danger === true && "popup-menu-item-danger")}
            style={
              item.depth === undefined
                ? undefined
                : {
                    paddingLeft: `calc(var(--space-2) + ${String(item.depth)} * var(--space-3))`,
                  }
            }
            disabled={item.disabled}
            tabIndex={-1}
            data-testid={`${testId}-item`}
            data-item={item.id}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            <span className="popup-menu-check" aria-hidden="true">
              {item.checked === true ? "✓" : ""}
            </span>
            <span className="popup-menu-label">{item.label}</span>
          </button>
        </Fragment>
      ))}
    </div>
  );
}
