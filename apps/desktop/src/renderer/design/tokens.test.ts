import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { colors, radii, shadows, sizes, spacing, textStyles, tokensCss, type ThemeId } from "./tokens";

const themes: readonly ThemeId[] = ["light", "dark"];

function color(name: string, theme: ThemeId): string {
  const token = colors.find((each) => each.name === name);
  if (token === undefined) {
    throw new Error(`No colour token named ${name}`);
  }
  return token[theme];
}

const textPairs: readonly (readonly [string, readonly string[]])[] = [
  ["ink", ["surface-page", "surface-raised", "surface-sunken", "surface-hover", "surface-selected", "person-soft", "agent-soft", "success-soft", "danger-soft"]],
  ["ink-muted", ["surface-page", "surface-raised", "surface-sunken", "surface-hover", "surface-selected", "agent-soft"]],
  ["ink-faint", ["surface-page", "surface-raised"]],
  ["on-brand", ["brand", "brand-hover"]],
  ["person-ink", ["surface-page", "surface-raised", "person-soft"]],
  ["agent-ink", ["surface-page", "surface-raised", "agent-soft"]],
  ["success-ink", ["surface-page", "surface-raised", "success-soft"]],
  ["danger-ink", ["surface-page", "surface-raised", "danger-soft"]],
];

const boundaryPairs: readonly (readonly [string, readonly string[]])[] = [
  ["line-strong", ["surface-page", "surface-raised", "surface-sunken"]],
  ["focus-ring", ["surface-page", "surface-raised", "surface-sunken", "surface-selected"]],
  ["brand", ["surface-page", "surface-raised"]],
  ["agent-line", ["surface-page", "surface-raised", "agent-soft"]],
];

describe("design tokens", () => {
  it("gives every colour a #rrggbb value in both themes", () => {
    for (const token of colors) {
      for (const theme of themes) {
        expect(token[theme], `${token.name} ${theme}`).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it("uses each token name once", () => {
    const names = [...colors, ...shadows, ...spacing, ...radii, ...sizes].map((each) => each.name);
    expect(new Set(names).size).toBe(names.length);
    const styleNames = textStyles.map((each) => each.name);
    expect(new Set(styleNames).size).toBe(styleNames.length);
  });

  it.each(themes)("keeps text at 4.5:1 or more in the %s theme", (theme) => {
    for (const [foreground, grounds] of textPairs) {
      for (const ground of grounds) {
        const ratio = contrastRatio(color(foreground, theme), color(ground, theme));
        expect(ratio, `${foreground} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each(themes)("keeps control borders and focus rings at 3:1 or more in the %s theme", (theme) => {
    for (const [foreground, grounds] of boundaryPairs) {
      for (const ground of grounds) {
        const ratio = contrastRatio(color(foreground, theme), color(ground, theme));
        expect(ratio, `${foreground} on ${ground}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("declares every colour for the light theme, the dark theme and the system dark preference", () => {
    const css = tokensCss();
    for (const token of colors) {
      const declared = css.split("\n").filter((line) => line.trim().startsWith(`--${token.name}:`));
      expect(declared, token.name).toHaveLength(3);
    }
    expect(css).toContain('[data-theme="dark"]');
    expect(css).toContain("@media (prefers-color-scheme: dark)");
  });

  it("writes a class for every text style", () => {
    const css = tokensCss();
    for (const style of textStyles) {
      expect(css).toContain(`.${style.name} {`);
    }
  });
});

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for a colour on itself", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#1f3b2d", "#1f3b2d")).toBe(1);
  });

  it("rejects colours that are not #rrggbb", () => {
    expect(() => contrastRatio("red", "#ffffff")).toThrow();
  });
});
