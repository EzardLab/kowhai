import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { appIconPath } from "./app-icon";

const appDir = join(__dirname, "../..");

describe("appIconPath", () => {
  it("points at the 1024 px icon in the desktop app's build folder", () => {
    expect(appIconPath(appDir)).toBe(join(appDir, "build", "icon.png"));
  });

  it("names a file that exists in the repository", () => {
    expect(existsSync(appIconPath(appDir))).toBe(true);
  });
});
