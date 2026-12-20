import { useEffect, useEffectEvent } from "react";
import { keyApplies, libraryKey, type LibraryKey } from "../library/library-keys";

function leaveHiddenFrame(): void {
  const focused = document.activeElement;
  if (focused instanceof HTMLIFrameElement && focused.closest("[hidden]") !== null) {
    focused.blur();
  }
}

function leaveHiddenFrameSoon(): void {
  window.setTimeout(leaveHiddenFrame, 0);
}

export function useLibraryKeys(active: boolean, onKey: (key: LibraryKey) => void): void {
  const press = useEffectEvent(onKey);
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    leaveHiddenFrame();
    const listen = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) {
        return;
      }
      const key = libraryKey(event);
      const target = event.target instanceof Element && event.target !== document.body ? event.target : null;
      if (key === null || !keyApplies(key, target)) {
        return;
      }
      event.preventDefault();
      press(key);
    };
    window.addEventListener("keydown", listen);
    window.addEventListener("blur", leaveHiddenFrameSoon);
    return () => {
      window.removeEventListener("keydown", listen);
      window.removeEventListener("blur", leaveHiddenFrameSoon);
    };
  }, [active]);
}
