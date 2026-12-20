import { readerShortcut } from "@kowhai/reader-bridge";
import { useEffect, useSyncExternalStore } from "react";
import type { PaletteStore } from "../search/search-palette";

function inTerminal(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(".xterm") !== null;
}

export function useSearchPalette(store: PaletteStore, platform: string): boolean {
  const open = useSyncExternalStore(store.subscribe, store.isOpen);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || inTerminal(event.target) || readerShortcut(event, platform) !== "search") {
        return;
      }
      event.preventDefault();
      store.toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [store, platform]);

  return open;
}
