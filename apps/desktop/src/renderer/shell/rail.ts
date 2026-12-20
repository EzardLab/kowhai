import type { AppView } from "./view-registry";

export interface RailEntry {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly tip?: string;
}

export interface RailGroups {
  readonly main: readonly RailEntry[];
  readonly paused: readonly RailEntry[];
  readonly end: readonly RailEntry[];
}

export const railIcons = {
  library: "M5 4h4v16H5zM10 4h4v16h-4zM15.5 5.2l3.4-.9 3.1 15.3-3.4.9z",
  sync: "M7 18.5h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.6-1.2A4.6 4.6 0 0 0 7 18.5z",
  view: "M4 4h16v16H4zM4 9h16",
  help: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.4v.6M12 16.8h.01",
} as const;

function entryOf(view: AppView): RailEntry {
  return {
    id: view.id,
    label: view.label,
    icon: view.icon ?? railIcons.view,
    ...(view.detail === undefined ? {} : { tip: view.detail }),
  };
}

export function railGroups(views: readonly AppView[]): RailGroups {
  const inSection = (section: AppView["section"]) => views.filter((view) => view.section === section).map(entryOf);
  return {
    main: [
      { id: "library", label: "書庫", icon: railIcons.library },
      ...inSection("library"),
    ],
    paused: inSection("work"),
    end: [...inSection("end"), { id: "sync", label: "同步", icon: railIcons.sync }],
  };
}

export type LibraryPress = "go" | "toggle-column" | "toggle-popover";

export function libraryPress({ onLibrary, narrow }: { readonly onLibrary: boolean; readonly narrow: boolean }): LibraryPress {
  if (!onLibrary) {
    return "go";
  }
  return narrow ? "toggle-popover" : "toggle-column";
}

export function keepsAskedPlace({ id, onReader, home }: { readonly id: string; readonly onReader: boolean; readonly home: string }): boolean {
  return onReader && id === home;
}

export function railLabel(groups: RailGroups, id: string): string {
  return [...groups.main, ...groups.paused, ...groups.end].find((entry) => entry.id === id)?.label ?? "書庫";
}
