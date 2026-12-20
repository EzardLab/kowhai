import { useLayoutEffect } from "react";
import { reviewKey, type ReviewKey } from "../review/review-keys";

const reachable = ".review-screen, .app-rail";
const typing = "input, textarea, select, [contenteditable]";
const pressable = "button, summary, a";

export function useReviewKeys(active: boolean, onKey: (key: ReviewKey) => void): void {
  useLayoutEffect(() => {
    if (!active) {
      return;
    }
    const listen = (event: KeyboardEvent): void => {
      const target = event.target instanceof Element ? event.target : document.body;
      if (event.defaultPrevented || (target !== document.body && target.closest(reachable) === null) || target.closest(typing) !== null) {
        return;
      }
      const key = reviewKey(event);
      if (key === null || (key === "confirm" && target.closest(pressable) !== null)) {
        return;
      }
      event.preventDefault();
      onKey(key);
    };
    window.addEventListener("keydown", listen);
    return () => {
      window.removeEventListener("keydown", listen);
    };
  });
}
