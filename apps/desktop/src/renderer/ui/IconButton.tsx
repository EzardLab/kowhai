import { useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { useHoverTip } from "../hooks/use-hover-tip";
import { classes } from "./classes";
import { Icon, type IconName } from "./Icon";
import { placeTip, type TipPlace } from "./tip-placement";

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label" | "title"> {
  readonly icon: IconName;
  readonly label: string;
  readonly hint?: string;
  readonly badge?: string;
  readonly tone?: "quiet" | "danger";
}

function Tip({ anchor, label, hint }: { readonly anchor: HTMLElement; readonly label: string; readonly hint: string | undefined }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<TipPlace | null>(null);
  useLayoutEffect(() => {
    const tip = ref.current;
    if (tip === null) {
      return;
    }
    const box = anchor.getBoundingClientRect();
    setPlace(placeTip(box, { width: tip.offsetWidth, height: tip.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }));
  }, [anchor, label, hint]);
  return createPortal(
    <span
      ref={ref}
      className="k-tip"
      aria-hidden="true"
      data-testid="icon-tip"
      data-side={place?.side ?? "below"}
      style={place === null ? { visibility: "hidden", left: 0, top: 0 } : { left: place.left, top: place.top }}
    >
      <span className="k-tip-label">{label}</span>
      {hint === undefined ? null : <span className="k-tip-hint">{hint}</span>}
    </span>,
    document.body,
  );
}

export function IconButton({ icon, label, hint, badge, tone = "quiet", type = "button", className, onPointerEnter, onPointerLeave, onPointerDown, onFocus, onBlur, onKeyDown, ...rest }: IconButtonProps) {
  const tip = useHoverTip();
  return (
    <button
      {...rest}
      type={type}
      className={classes("k-icon-button", `k-icon-button-${tone}`, className)}
      aria-label={label}
      {...(hint === undefined ? {} : { "aria-description": hint })}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        if (event.pointerType === "touch") {
          return;
        }
        tip.hover(event.currentTarget);
      }}
      onPointerLeave={(event) => {
        onPointerLeave?.(event);
        tip.hide();
      }}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        tip.hide();
      }}
      onFocus={(event) => {
        onFocus?.(event);
        if (event.currentTarget.matches(":focus-visible")) {
          tip.focus(event.currentTarget);
        }
      }}
      onBlur={(event) => {
        onBlur?.(event);
        tip.hide();
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.key === "Escape") {
          tip.hide();
        }
      }}
    >
      <Icon name={icon} />
      {badge === undefined ? null : (
        <span className="k-icon-button-badge" aria-hidden="true">
          {badge}
        </span>
      )}
      {tip.anchor === null ? null : <Tip anchor={tip.anchor} label={label} hint={hint} />}
    </button>
  );
}
