import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { formatWindowPlace, parseWindowPlace, type Bounds, type WindowPlace } from "./boundaries/window-place-file";

const windowPlaceFile = "window-place.json";
const reachableWidth = 120;
const titleBarHeight = 32;

export function loadWindowPlace(dataDir: string): WindowPlace | undefined {
  try {
    return parseWindowPlace(readFileSync(join(dataDir, windowPlaceFile), "utf8"));
  } catch {
    return undefined;
  }
}

export function saveWindowPlace(dataDir: string, place: WindowPlace): void {
  const path = join(dataDir, windowPlaceFile);
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, formatWindowPlace(place));
  renameSync(temporary, path);
}

function titleBarReachable(bounds: Bounds, area: Bounds): boolean {
  const shownWidth = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
  return shownWidth >= reachableWidth && bounds.y >= area.y - titleBarHeight / 2 && bounds.y + titleBarHeight <= area.y + area.height;
}

export function reachableBounds(bounds: Bounds, workAreas: readonly Bounds[], primary: Bounds): Bounds {
  if (workAreas.some((area) => titleBarReachable(bounds, area))) {
    return bounds;
  }
  const width = Math.min(bounds.width, primary.width);
  const height = Math.min(bounds.height, primary.height);
  return {
    x: primary.x + Math.round((primary.width - width) / 2),
    y: primary.y + Math.round((primary.height - height) / 2),
    width,
    height,
  };
}
