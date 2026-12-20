import type { HistoryShortcut } from "@kowhai/reader-bridge";
import { goneMessage, newsAction, newsMessage, type UndoBridge, type UndoNews } from "../../shared/undo";
import type { ToastRequest } from "./toast";

export function undoToast(news: UndoNews, runOwn: (action: HistoryShortcut, news: UndoNews) => void): ToastRequest {
  const action = newsAction(news);
  if (action === undefined) {
    return { message: newsMessage(news) };
  }
  return {
    message: newsMessage(news),
    action: {
      label: action === "undo" ? "復原" : "重做",
      testId: action === "undo" ? "toast-undo" : "toast-redo",
      run: () => {
        runOwn(action, news);
      },
    },
  };
}

export async function runOwnStep(bridge: Pick<UndoBridge, "undo" | "redo">, action: HistoryShortcut, news: UndoNews, show: (request: ToastRequest) => void): Promise<void> {
  const run = action === "undo" ? await bridge.undo(news.step) : await bridge.redo(news.step);
  if (!run.ran) {
    show({ message: goneMessage(action, news.label) });
  }
}

export function marksChangedBy(news: UndoNews): boolean {
  return (news.kind === "undone" || news.kind === "redone") && news.parts.includes("annotations");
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
