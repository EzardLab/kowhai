import { useCallback, useEffect, useRef, useState } from "react";

const hoverDelay = 400;
const warmWindow = 300;
let lastTipClosedAt = Number.NEGATIVE_INFINITY;

export interface HoverTip {
  readonly anchor: HTMLElement | null;
  readonly hover: (element: HTMLElement) => void;
  readonly focus: (element: HTMLElement) => void;
  readonly hide: () => void;
}

export function useHoverTip(): HoverTip {
  const timer = useRef<number | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    setAnchor((was) => {
      if (was !== null) {
        lastTipClosedAt = performance.now();
      }
      return null;
    });
  }, [clearTimer]);

  const hover = useCallback(
    (element: HTMLElement) => {
      clearTimer();
      if (performance.now() - lastTipClosedAt < warmWindow) {
        setAnchor(element);
        return;
      }
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setAnchor(element);
      }, hoverDelay);
    },
    [clearTimer],
  );

  const focus = useCallback(
    (element: HTMLElement) => {
      clearTimer();
      setAnchor(element);
    },
    [clearTimer],
  );

  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    if (anchor === null) {
      return undefined;
    }
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.addEventListener("blur", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("blur", hide);
    };
  }, [anchor, hide]);

  return { anchor, hover, focus, hide };
}
