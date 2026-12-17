import { parseJson } from "@kowhai/core";
import { z } from "zod";
import type { ReaderLocation } from "./boundaries/reader-window";

const namedScales = ["auto", "page-actual", "page-fit", "page-height", "page-width"] as const;

const viewStateSchema = z.object({
  pageIndex: z.number().int().min(0),
  scale: z.union([z.number().positive(), z.enum(namedScales)]).optional(),
  top: z.number().optional(),
  left: z.number().optional(),
  scrollMode: z.number().int().min(0).optional(),
  spreadMode: z.number().int().min(0).optional(),
});

export type ReaderViewState = z.infer<typeof viewStateSchema>;

export function parseViewState(value: unknown): ReaderViewState | undefined {
  const parsed = viewStateSchema.safeParse(value);
  if (!parsed.success) {
    return undefined;
  }
  const { pageIndex, scale, top, left, scrollMode, spreadMode } = parsed.data;
  return {
    pageIndex,
    ...(scale === undefined ? {} : { scale }),
    ...(top === undefined ? {} : { top }),
    ...(left === undefined ? {} : { left }),
    ...(scrollMode === undefined ? {} : { scrollMode }),
    ...(spreadMode === undefined ? {} : { spreadMode }),
  };
}

const rememberedEntry = z.tuple([z.string(), z.unknown()]);

export function parseRememberedViews(text: string): readonly (readonly [string, ReaderViewState])[] {
  const parsed = parseJson(z.array(z.unknown()), text);
  if (!parsed.ok) {
    return [];
  }
  return parsed.value.flatMap((entry) => {
    const pair = rememberedEntry.safeParse(entry);
    const state = pair.success ? parseViewState(pair.data[1]) : undefined;
    return pair.success && state !== undefined ? [[pair.data[0], state] as const] : [];
  });
}

export function pageIndexFromViewState(state: unknown): number | undefined {
  if (typeof state !== "object" || state === null) {
    return undefined;
  }
  const page: unknown = Reflect.get(state, "pageIndex");
  return typeof page === "number" && Number.isInteger(page) && page >= 0 ? page : undefined;
}

export function locationFor(readerId: string | undefined, page: number): ReaderLocation {
  return readerId === undefined ? { pageIndex: page } : { annotationID: readerId };
}

export interface ViewStateListeners {
  readonly onPageChange?: (page: number) => void;
  readonly onViewStateChange?: (state: ReaderViewState) => void;
}

export function viewStateHandler(listeners: ViewStateListeners): (state: unknown, primary: unknown) => void {
  return (state, primary) => {
    if (primary === false) {
      return;
    }
    const page = pageIndexFromViewState(state);
    if (page !== undefined) {
      listeners.onPageChange?.(page);
    }
    const view = parseViewState(state);
    if (view !== undefined) {
      listeners.onViewStateChange?.(view);
    }
  };
}
