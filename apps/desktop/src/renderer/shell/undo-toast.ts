import type { HistoryShortcut } from "@kowhai/reader-bridge";
import { newsAction, newsMessage, type UndoNews } from "../../shared/undo";
import type { ToastRequest } from "./toast";

export function undoToast(news: UndoNews, run: (action: HistoryShortcut) => void): ToastRequest {
  const action = newsAction(news);
  return {
    message: newsMessage(news),
    action: {
      label: action === "undo" ? "復原" : "重做",
      testId: action === "undo" ? "toast-undo" : "toast-redo",
      run: () => {
        run(action);
      },
    },
  };
}

export function marksChangedBy(news: UndoNews): boolean {
  return news.kind !== "done" && news.parts.includes("annotations");
}

export function freshNews(news: UndoNews | null, seen: number): news is UndoNews {
  return news !== null && news.serial > seen;
}

export function runHistory(action: HistoryShortcut): void {
  const run = action === "undo" ? window.kowhai.undo.undo : window.kowhai.undo.redo;
  run().catch((error: unknown) => {
    console.error(`Failed to ${action}`, error);
  });
}
