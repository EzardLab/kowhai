import { colors, type ThemeId } from "./tokens";

const thumb = { rest: "line-strong", hover: "ink-muted", active: "brand" } as const;

export const scrollbarTokens = Object.values(thumb);

function colorOf(name: string, theme: ThemeId): string {
  const token = colors.find((color) => color.name === name);
  if (token === undefined) {
    throw new Error(`No colour token named ${name}`);
  }
  return token[theme];
}

function declarations(theme: ThemeId): string {
  return Object.entries(thumb)
    .map(([state, name]) => `--scrollbar-${state}: ${colorOf(name, theme)};`)
    .join(" ");
}

export function scrollbarCss(platform: string): string {
  if (platform === "darwin") {
    return "";
  }
  return `
:root, [data-theme="light"] { ${declarations("light")} }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${declarations("dark")} } }
[data-theme="dark"] { ${declarations("dark")} }
@media (forced-colors: none) {
  ::-webkit-scrollbar { width: 12px; height: 12px; }
  ::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; }
  ::-webkit-scrollbar-thumb { min-width: 36px; min-height: 36px; border: 3px solid transparent; border-radius: 6px; background-color: var(--scrollbar-rest); background-clip: padding-box; }
  ::-webkit-scrollbar-thumb:hover { background-color: var(--scrollbar-hover); }
  ::-webkit-scrollbar-thumb:active { background-color: var(--scrollbar-active); }
}
`;
}
