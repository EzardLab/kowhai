import { allPapers, type LibraryFolder } from "../library/library-folder";
import { parseRoute, routeHash, type Screen } from "./route";

export interface Place {
  readonly screen: Screen;
  readonly folder: LibraryFolder;
  readonly columnHidden: boolean;
  readonly paperId: string | null;
}

export interface PlaceStorage {
  readonly getItem: (key: string) => string | null;
  readonly setItem: (key: string, value: string) => void;
}

export interface PlaceMemory {
  readonly current: () => Place;
  readonly update: (change: Partial<Place>) => void;
}

export interface StartingPoint {
  readonly hash: string;
  readonly paperId: string | null;
}

export const placeKey = "kowhai.place";
export const firstPlace: Place = { screen: "library", folder: allPapers, columnHidden: false, paperId: null };

function nonEmpty(value: string | null): string | null {
  return value === "" ? null : value;
}

function parseFolder(kind: string | null, id: string | null): LibraryFolder {
  if (kind === "unfiled") {
    return { kind: "unfiled" };
  }
  return kind === "collection" && id !== null ? { kind: "collection", id } : allPapers;
}

export function parsePlace(text: string | null): Place {
  const fields = new URLSearchParams(text ?? "");
  return {
    screen: nonEmpty(fields.get("screen")) ?? firstPlace.screen,
    folder: parseFolder(fields.get("folder"), nonEmpty(fields.get("collection"))),
    columnHidden: fields.get("column") === "hidden",
    paperId: nonEmpty(fields.get("paper")),
  };
}

export function formatPlace({ screen, folder, columnHidden, paperId }: Place): string {
  return new URLSearchParams({
    screen,
    folder: folder.kind,
    ...(folder.kind === "collection" ? { collection: folder.id } : {}),
    column: columnHidden ? "hidden" : "shown",
    ...(paperId === null ? {} : { paper: paperId }),
  }).toString();
}

export function placeMemoryIn(storage: PlaceStorage): PlaceMemory {
  const state = { place: parsePlace(storage.getItem(placeKey)) };
  return {
    current: () => state.place,
    update: (change) => {
      state.place = { ...state.place, ...change };
      try {
        storage.setItem(placeKey, formatPlace(state.place));
      } catch {
        return;
      }
    },
  };
}

export function startingPoint(hash: string, place: Place): StartingPoint {
  const start = hash === "" ? routeHash({ screen: place.screen, sample: false }) : hash;
  return { hash: start, paperId: parseRoute(start).screen === "reader" ? place.paperId : null };
}
