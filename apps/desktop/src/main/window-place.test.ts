import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadWindowPlace, reachableBounds, saveWindowPlace } from "./window-place";

const laptop = { x: 0, y: 0, width: 1536, height: 824 };
const monitor = { x: 1536, y: -200, width: 2560, height: 1400 };

const tempDir = () => mkdtemp(join(tmpdir(), "kowhai-window-place-"));

describe("the saved window place", () => {
  it("is nothing before the first close", async () => {
    expect(loadWindowPlace(await tempDir())).toBeUndefined();
  });

  it("comes back as it was saved", async () => {
    const dataDir = await tempDir();
    const place = { bounds: { x: -8, y: 12, width: 1300, height: 760 }, maximized: true };
    saveWindowPlace(dataDir, place);
    expect(loadWindowPlace(dataDir)).toEqual(place);
  });

  it("ignores a file it cannot use", async () => {
    const dataDir = await tempDir();
    for (const text of ["", "not json", "null", '{"x":1}', '{"x":0,"y":0,"width":3,"height":700}', '{"x":0,"y":0,"width":"900","height":700}']) {
      await writeFile(join(dataDir, "window-place.json"), text);
      expect(loadWindowPlace(dataDir)).toBeUndefined();
    }
  });
});

describe("reachableBounds", () => {
  it("keeps a window that is on any screen, also when it hangs over an edge", () => {
    const onMonitor = { x: 2000, y: -100, width: 1200, height: 800 };
    expect(reachableBounds(onMonitor, [laptop, monitor], laptop)).toEqual(onMonitor);
    const snapped = { x: -7, y: 0, width: 782, height: 831 };
    expect(reachableBounds(snapped, [laptop], laptop)).toEqual(snapped);
  });

  it("brings a window back to the main screen when its own screen is gone", () => {
    expect(reachableBounds({ x: 2000, y: -100, width: 1200, height: 800 }, [laptop], laptop)).toEqual({ x: 168, y: 12, width: 1200, height: 800 });
  });

  it("shrinks a window that is larger than the main screen", () => {
    expect(reachableBounds({ x: 1600, y: 0, width: 2400, height: 1300 }, [laptop], laptop)).toEqual(laptop);
  });

  it("brings back a window whose title bar is above or below the screen", () => {
    for (const y of [-400, 820]) {
      expect(reachableBounds({ x: 100, y, width: 1200, height: 800 }, [laptop], laptop).y).toBe(12);
    }
  });
});
