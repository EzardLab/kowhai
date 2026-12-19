import { readerShortcut } from "@kowhai/reader-bridge";
import { useEffect, useEffectEvent, useRef } from "react";

interface ReaderSidebar {
  readonly savedOpen: () => boolean;
  readonly setOpen: (open: boolean) => void;
}

interface ReadingModeEffects {
  readonly reading: boolean;
  readonly onReadingChange: (reading: boolean) => void;
  readonly keysActive: boolean;
  readonly platform: string;
  readonly onShortcut: () => void;
}

export type OpeningSidebar = (savedOpen: boolean) => boolean;

export function useReadingMode({ reading, onReadingChange, keysActive, platform, onShortcut }: ReadingModeEffects): void {
  const shortcut = useEffectEvent(onShortcut);

  useEffect(() => {
    onReadingChange(reading);
  }, [reading, onReadingChange]);

  useEffect(() => {
    if (!keysActive) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent) => {
      if (readerShortcut(event, platform) === "reading-mode") {
        event.preventDefault();
        shortcut();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [keysActive, platform]);
}

export function useReadingSidebar(reading: boolean, sidebar: () => ReaderSidebar | undefined): OpeningSidebar {
  const reopenSidebarRef = useRef(false);
  const currentSidebar = useEffectEvent(sidebar);

  useEffect(() => {
    const current = currentSidebar();
    if (current === undefined) {
      return;
    }
    if (reading) {
      if (current.savedOpen()) {
        reopenSidebarRef.current = true;
        current.setOpen(false);
      }
    } else if (reopenSidebarRef.current) {
      reopenSidebarRef.current = false;
      current.setOpen(true);
    }
  }, [reading]);

  return (savedOpen) => {
    reopenSidebarRef.current = reading && savedOpen;
    return savedOpen && !reading;
  };
}
