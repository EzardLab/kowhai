export type PanelId = "folders" | "notes-papers" | "notes-quotes" | "review-quote" | "reader-annotations" | "agent";
export type PanelSide = "left" | "right";

export interface PanelKind {
  readonly side: PanelSide;
  readonly label: string;
  readonly smallest: number;
}

export const panelKinds: Readonly<Record<PanelId, PanelKind>> = {
  folders: { side: "left", label: "資料夾欄", smallest: 160 },
  "notes-papers": { side: "left", label: "論文欄", smallest: 180 },
  "notes-quotes": { side: "right", label: "引用欄", smallest: 220 },
  "review-quote": { side: "right", label: "原文欄", smallest: 220 },
  "reader-annotations": { side: "right", label: "標註欄", smallest: 220 },
  agent: { side: "right", label: "AI 對話欄", smallest: 320 },
};

const panelIds: readonly PanelId[] = ["folders", "notes-papers", "notes-quotes", "review-quote", "reader-annotations", "agent"];
const contentWidth = 320;
const widestSaved = 4000;

interface Edges {
  readonly left: number;
  readonly right: number;
}

export function panelRoom(side: PanelSide, panel: Edges, content: Edges): number {
  return (side === "left" ? content.right - panel.left : panel.right - content.left) - contentWidth;
}

export interface PanelDrag {
  readonly side: PanelSide;
  readonly start: number;
  readonly by: number;
  readonly smallest: number;
  readonly largest: number;
}

export function draggedWidth({ side, start, by, smallest, largest }: PanelDrag): number {
  const wanted = start + (side === "left" ? by : -by);
  return Math.round(Math.min(Math.max(start, largest), Math.max(Math.min(start, smallest), wanted)));
}

export function parsePanelWidth(id: PanelId, saved: string | null): number | undefined {
  const width = Number(saved ?? "");
  return Number.isInteger(width) && width >= panelKinds[id].smallest && width <= widestSaved ? width : undefined;
}

const storageKey = (id: PanelId): string => `kowhai.panel.${id}`;

export function savedPanelWidth(id: PanelId): number | undefined {
  try {
    return parsePanelWidth(id, window.localStorage.getItem(storageKey(id)));
  } catch {
    return undefined;
  }
}

export function savePanelWidth(id: PanelId, width: number | undefined): void {
  try {
    if (width === undefined) {
      window.localStorage.removeItem(storageKey(id));
    } else {
      window.localStorage.setItem(storageKey(id), String(width));
    }
  } catch {
    return;
  }
}

export function showPanelWidth(id: PanelId, width: number | undefined): void {
  const { style } = document.documentElement;
  if (width === undefined) {
    style.removeProperty(`--panel-${id}`);
  } else {
    style.setProperty(`--panel-${id}`, `${width}px`);
  }
}

export function restorePanelWidths(): void {
  for (const id of panelIds) {
    showPanelWidth(id, savedPanelWidth(id));
  }
}
