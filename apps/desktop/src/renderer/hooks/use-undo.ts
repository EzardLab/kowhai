import { isHistoryShortcut, readerShortcut } from "@kowhai/reader-bridge";
import { useEffect, useEffectEvent } from "react";
import { typingFields } from "../shell/shortcut-sheet-key";
import { toasts } from "../shell/toast";
import { freshNews, marksChangedBy, runHistory, runOwnStep, undoToast } from "../shell/undo-toast";

function typingIn(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(`${typingFields}, .xterm`) !== null;
}

export function useUndo(platform: string, onMarksChanged: () => void): void {
  const marksChanged = useEffectEvent(onMarksChanged);
  useEffect(() => {
    let seen: number | undefined;
    window.kowhai.undo
      .state()
      .then((state) => {
        seen ??= state.news?.serial ?? 0;
      })
      .catch((error: unknown) => {
        console.error("Failed to read what can be undone", error);
      });
    const stop = window.kowhai.undo.onChanged((state) => {
      const news = state.news;
      if (!freshNews(news, seen ?? 0)) {
        return;
      }
      seen = news.serial;
      toasts.show(
        undoToast(news, (action, about) => {
          runOwnStep(window.kowhai.undo, action, about, toasts.show).catch((error: unknown) => {
            console.error(`Failed to ${action}`, error);
          });
        }),
      );
      if (marksChangedBy(news)) {
        marksChanged();
      }
    });
    const onKey = (event: KeyboardEvent) => {
      const shortcut = event.defaultPrevented || event.isComposing || typingIn(event.target) ? undefined : readerShortcut(event, platform);
      if (shortcut !== undefined && isHistoryShortcut(shortcut)) {
        event.preventDefault();
        runHistory(shortcut);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      stop();
      window.removeEventListener("keydown", onKey);
    };
  }, [platform]);
}
