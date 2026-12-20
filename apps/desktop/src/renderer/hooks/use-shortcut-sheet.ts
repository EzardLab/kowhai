import { useEffect, useEffectEvent } from "react";
import { opensShortcutSheet, typingFields } from "../shell/shortcut-sheet-key";

export function useShortcutSheet(onOpen: () => void): void {
  const open = useEffectEvent(onOpen);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof Element && event.target.closest(typingFields) !== null;
      if (opensShortcutSheet(event, typing)) {
        event.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);
}
