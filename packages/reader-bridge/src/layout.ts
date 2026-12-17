import { parseJson } from "@kowhai/core";
import { z } from "zod";

export const sidebarViews = ["thumbnails", "outline"] as const;
export type SidebarView = (typeof sidebarViews)[number];

export const sidebarWidthRange = { min: 160, max: 480 } as const;

export interface SidebarLayout {
  readonly sidebarOpen: boolean;
  readonly sidebarWidth: number;
  readonly sidebarView: SidebarView;
}

export interface ReaderLayout extends SidebarLayout {
  readonly panelOpen: boolean;
  readonly readingMode: boolean;
}

export const defaultReaderLayout: ReaderLayout = {
  sidebarOpen: false,
  sidebarWidth: 240,
  sidebarView: "thumbnails",
  panelOpen: true,
  readingMode: false,
};

const zoteroAnnotationsView = "annotations";

const savedLayoutSchema = z.object({
  sidebarOpen: z.boolean().optional().catch(undefined),
  sidebarWidth: z.number().optional().catch(undefined),
  sidebarView: z.enum([...sidebarViews, zoteroAnnotationsView]).optional().catch(undefined),
  panelOpen: z.boolean().optional().catch(undefined),
  readingMode: z.boolean().optional().catch(undefined),
});

export function clampSidebarWidth(width: number): number {
  return Math.round(Math.min(sidebarWidthRange.max, Math.max(sidebarWidthRange.min, width)));
}

export function parseReaderLayout(text: string | null): ReaderLayout {
  if (text === null) {
    return defaultReaderLayout;
  }
  const parsed = parseJson(savedLayoutSchema, text);
  if (!parsed.ok) {
    return defaultReaderLayout;
  }
  const saved = parsed.value;
  const view = saved.sidebarView === undefined || saved.sidebarView === zoteroAnnotationsView ? undefined : saved.sidebarView;
  return {
    sidebarOpen: view === undefined ? defaultReaderLayout.sidebarOpen : (saved.sidebarOpen ?? defaultReaderLayout.sidebarOpen),
    sidebarWidth: saved.sidebarWidth === undefined || !Number.isFinite(saved.sidebarWidth) ? defaultReaderLayout.sidebarWidth : clampSidebarWidth(saved.sidebarWidth),
    sidebarView: view ?? defaultReaderLayout.sidebarView,
    panelOpen: saved.panelOpen ?? defaultReaderLayout.panelOpen,
    readingMode: saved.readingMode ?? defaultReaderLayout.readingMode,
  };
}

export interface SidebarCallbacks {
  readonly onToggleSidebar: (open: unknown) => void;
  readonly onChangeSidebarWidth: (width: unknown) => void;
  readonly onChangeSidebarView: (view: unknown) => void;
}

function isSidebarView(value: unknown): value is SidebarView {
  return sidebarViews.some((view) => view === value);
}

export function sidebarCallbacks(onChange: (change: Partial<SidebarLayout>) => void): SidebarCallbacks {
  return {
    onToggleSidebar: (open) => {
      if (typeof open === "boolean") {
        onChange({ sidebarOpen: open });
      }
    },
    onChangeSidebarWidth: (width) => {
      if (typeof width === "number" && Number.isFinite(width)) {
        onChange({ sidebarWidth: clampSidebarWidth(width) });
      }
    },
    onChangeSidebarView: (view) => {
      if (isSidebarView(view)) {
        onChange({ sidebarView: view });
      }
    },
  };
}
