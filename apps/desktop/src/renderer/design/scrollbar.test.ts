import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { scrollbarCss, scrollbarTokens } from "./scrollbar";
import { colors, type ThemeId } from "./tokens";

const themes: readonly ThemeId[] = ["light", "dark"];
const grounds = ["surface-page", "surface-raised", "surface-sunken"];

function color(name: string, theme: ThemeId): string {
  const token = colors.find((candidate) => candidate.name === name);
  if (token === undefined) {
    throw new Error(`No colour token named ${name}`);
  }
  return token[theme];
}

describe("scrollbarCss", () => {
  it("leaves macOS with its own scrollbars", () => {
    expect(scrollbarCss("darwin")).toBe("");
  });

  it.each(["win32", "linux"])("paints the thumb from the colour tokens in both themes on %s", (platform) => {
    const css = scrollbarCss(platform);
    for (const theme of themes) {
      for (const name of scrollbarTokens) {
        expect(css, `${name} in ${theme}`).toContain(color(name, theme));
      }
    }
  });

  it.each(themes)("keeps the thumb at 3:1 or more in the %s theme", (theme) => {
    for (const name of scrollbarTokens) {
      for (const ground of grounds) {
        expect(contrastRatio(color(name, theme), color(ground, theme)), `${name} on ${ground}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
