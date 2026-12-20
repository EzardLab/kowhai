import { useEffect, useEffectEvent } from "react";
import { keyApplies, libraryKey, type LibraryKey } from "../library/library-keys";

export function useLibraryKeys(active: boolean, onKey: (key: LibraryKey) => void): void {
  const press = useEffectEvent(onKey);
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    if (document.activeElement instanceof HTMLIFrameElement) {
      document.activeElement.blur();
    }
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
    return () => {
      window.removeEventListener("keydown", listen);
    };
  }, [active]);
}
