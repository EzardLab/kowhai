export type SpreadMode = 0 | 1 | 2;
export type ScrollMode = 0 | 1 | 2;
export type SplitType = "horizontal" | "vertical" | undefined;

export const spreadModes = { single: 0, double: 1, doubleCover: 2 } as const satisfies Record<string, SpreadMode>;
export const scrollModes = { vertical: 0, horizontal: 1, wrapped: 2 } as const satisfies Record<string, ScrollMode>;

export interface ViewMode {
  readonly spread: SpreadMode;
  readonly scroll: ScrollMode;
}

export interface ReaderViewState extends ViewMode {
  readonly canCopy: boolean;
  readonly canZoomIn: boolean;
  readonly canZoomOut: boolean;
  readonly zoomAuto: boolean;
  readonly zoomPageWidth: boolean;
  readonly zoomPageHeight: boolean;
  readonly split: SplitType;
}

export interface ReaderViewControls {
  readonly state: () => ReaderViewState | undefined;
  readonly copy: () => void;
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly zoomAuto: () => void;
  readonly zoomPageWidth: () => void;
  readonly zoomPageHeight: () => void;
  readonly setSpreadMode: (mode: SpreadMode) => void;
  readonly setScrollMode: (mode: ScrollMode) => void;
  readonly toggleHorizontalSplit: () => void;
  readonly toggleVerticalSplit: () => void;
  readonly openViewOptions: () => void;
}

export interface ContextMenuItem {
  readonly label: string;
  readonly onCommand: () => void;
  readonly checked?: boolean;
  readonly disabled?: boolean;
  readonly persistent?: boolean;
}

export type ContextMenuGroups = readonly (readonly ContextMenuItem[])[];

export function spreadModeFrom(value: unknown): SpreadMode | undefined {
  return value === 0 || value === 1 || value === 2 ? value : undefined;
}

export function scrollModeFrom(value: unknown): ScrollMode | undefined {
  return value === 0 || value === 1 || value === 2 ? value : undefined;
}

export function viewModeFromViewState(state: unknown): ViewMode | undefined {
  if (typeof state !== "object" || state === null) {
    return undefined;
  }
  const spread = spreadModeFrom(Reflect.get(state, "spreadMode"));
  const scroll = scrollModeFrom(Reflect.get(state, "scrollMode"));
  return spread === undefined || scroll === undefined ? undefined : { spread, scroll };
}

export function spreadAllowed(scroll: ScrollMode): boolean {
  return scroll !== scrollModes.horizontal;
}

export function viewMenu(controls: ReaderViewControls): ContextMenuGroups {
  const state = controls.state();
  if (state === undefined) {
    return [[{ label: "更多檢視選項…", onCommand: controls.openViewOptions }]];
  }
  const spreads = !spreadAllowed(state.scroll);
  const copy: readonly ContextMenuItem[] = state.canCopy ? [{ label: "複製", onCommand: controls.copy }] : [];
  return [
    copy,
    [
      { label: "放大", disabled: !state.canZoomIn, persistent: true, onCommand: controls.zoomIn },
      { label: "縮小", disabled: !state.canZoomOut, persistent: true, onCommand: controls.zoomOut },
      { label: "自動縮放", checked: state.zoomAuto, onCommand: controls.zoomAuto },
      { label: "符合頁寬", checked: state.zoomPageWidth, onCommand: controls.zoomPageWidth },
      { label: "符合頁高", checked: state.zoomPageHeight, onCommand: controls.zoomPageHeight },
    ],
    [
      { label: "單頁", checked: state.spread === spreadModes.single, disabled: spreads, onCommand: () => { controls.setSpreadMode(spreadModes.single); } },
      { label: "雙頁", checked: state.spread === spreadModes.double, disabled: spreads, onCommand: () => { controls.setSpreadMode(spreadModes.double); } },
      {
        label: "雙頁（第一頁單獨）",
        checked: state.spread === spreadModes.doubleCover,
        disabled: spreads,
        onCommand: () => { controls.setSpreadMode(spreadModes.doubleCover); },
      },
    ],
    [
      { label: "垂直捲動", checked: state.scroll === scrollModes.vertical, onCommand: () => { controls.setScrollMode(scrollModes.vertical); } },
      { label: "水平捲動", checked: state.scroll === scrollModes.horizontal, onCommand: () => { controls.setScrollMode(scrollModes.horizontal); } },
      { label: "平鋪捲動", checked: state.scroll === scrollModes.wrapped, onCommand: () => { controls.setScrollMode(scrollModes.wrapped); } },
    ],
    [
      { label: "左右分割畫面", checked: state.split === "vertical", onCommand: controls.toggleVerticalSplit },
      { label: "上下分割畫面", checked: state.split === "horizontal", onCommand: controls.toggleHorizontalSplit },
    ],
    [{ label: "更多檢視選項…", onCommand: controls.openViewOptions }],
  ].filter((group) => group.length > 0);
}
