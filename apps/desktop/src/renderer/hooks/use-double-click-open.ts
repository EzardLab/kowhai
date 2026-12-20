import { useRef, type MouseEvent } from "react";
import { firstPressedPaper, repeatClick } from "../library/double-click";

function paperIdAt(target: EventTarget): string | null {
  if (!(target instanceof Element)) {
    return null;
  }
  return target.closest<HTMLElement>("[data-paper-id]")?.dataset["paperId"] ?? null;
}

function swallow(event: MouseEvent): void {
  event.preventDefault();
  event.stopPropagation();
}

export interface DoubleClickOpen {
  readonly onMouseDownCapture: (event: MouseEvent) => void;
  readonly onClickCapture: (event: MouseEvent) => void;
  readonly onDoubleClickCapture: (event: MouseEvent) => void;
}

export function useDoubleClickOpen(onOpen: (paperId: string) => void): DoubleClickOpen {
  const pressed = useRef<string | null>(null);
  return {
    onMouseDownCapture: (event) => {
      pressed.current = firstPressedPaper(pressed.current, event, paperIdAt(event.target));
      if (repeatClick(pressed.current, event).kind !== "own") {
        swallow(event);
      }
    },
    onClickCapture: (event) => {
      const repeat = repeatClick(pressed.current, event);
      if (repeat.kind === "own") {
        return;
      }
      swallow(event);
      if (repeat.kind === "open") {
        onOpen(repeat.paperId);
      }
    },
    onDoubleClickCapture: (event) => {
      if (repeatClick(pressed.current, event).kind !== "own") {
        swallow(event);
      }
    },
  };
}
