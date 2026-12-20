import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PaperDetailEditNote, PaperDetailName } from "../../shared/paper-details-api";
import { useHoverTip } from "../hooks/use-hover-tip";
import { placeTip, type TipPlace } from "../ui/tip-placement";
import { detailLabels, editNote } from "./paper-details-form";

function MarkTip({ anchor, text }: { readonly anchor: HTMLElement; readonly text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<TipPlace | null>(null);
  useLayoutEffect(() => {
    const tip = ref.current;
    if (tip === null) {
      return;
    }
    const box = anchor.getBoundingClientRect();
    setPlace(placeTip(box, { width: tip.offsetWidth, height: tip.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }));
  }, [anchor, text]);
  return createPortal(
    <span
      ref={ref}
      className="k-tip"
      aria-hidden="true"
      data-testid="paper-detail-mark-tip"
      data-side={place?.side ?? "below"}
      style={place === null ? { visibility: "hidden", left: 0, top: 0 } : { left: place.left, top: place.top }}
    >
      <span className="k-tip-label">{text}</span>
    </span>,
    document.body,
  );
}

export function EditedMark({ detail, note }: { readonly detail: PaperDetailName; readonly note: PaperDetailEditNote | undefined }) {
  const tip = useHoverTip();
  if (note === undefined) {
    return null;
  }
  const text = `${detailLabels[detail]}：${editNote(note)}`;
  return (
    <span
      className="paper-detail-mark"
      role="img"
      tabIndex={0}
      aria-label={text}
      data-testid="paper-detail-mark"
      data-detail={detail}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") {
          tip.hover(event.currentTarget);
        }
      }}
      onPointerLeave={tip.hide}
      onFocus={(event) => {
        tip.focus(event.currentTarget);
      }}
      onBlur={tip.hide}
    >
      {tip.anchor === null ? null : <MarkTip anchor={tip.anchor} text={text} />}
    </span>
  );
}
