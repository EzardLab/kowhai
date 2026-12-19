import { isTabShortcut, readerShortcut, type TabShortcut } from "@kowhai/reader-bridge";
import { useCallback, useEffect, useRef } from "react";

export type PressTabShortcut = (shortcut: TabShortcut) => void;

function leavePdfFrame(): void {
  if (document.activeElement instanceof HTMLIFrameElement) {
    document.activeElement.blur();
  }
}

export function useTabKeys(platform: string, onShortcut: PressTabShortcut): PressTabShortcut {
  const latest = useRef(onShortcut);
  useEffect(() => {
    latest.current = onShortcut;
  });
  const press = useCallback((shortcut: TabShortcut) => {
    leavePdfFrame();
    latest.current(shortcut);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const shortcut = event.defaultPrevented ? undefined : readerShortcut(event, platform);
      if (shortcut !== undefined && isTabShortcut(shortcut)) {
        event.preventDefault();
        press(shortcut);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [platform, press]);

  return press;
}
