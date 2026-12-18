export type ThemeId = "light" | "dark";

export interface ColorToken {
  readonly name: string;
  readonly light: string;
  readonly dark: string;
  readonly usage: string;
}

export interface LengthToken {
  readonly name: string;
  readonly value: string;
  readonly usage: string;
}

export interface TextStyle {
  readonly name: string;
  readonly family: FontFamilyKey;
  readonly fontSize: string;
  readonly lineHeight: string;
  readonly fontWeight: number;
  readonly letterSpacing?: string;
  readonly usage: string;
}

export type FontFamilyKey = "sans" | "serif" | "mono";

export const fontFamilies: Readonly<Record<FontFamilyKey, string>> = {
  sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang TC", "Microsoft JhengHei UI", "Microsoft JhengHei", "Noto Sans CJK TC", "Noto Sans TC", "Source Han Sans TC", sans-serif',
  serif: '"Iowan Old Style", "Source Serif 4", Georgia, "Songti TC", "Noto Serif CJK TC", "Noto Serif TC", "Source Han Serif TC", PMingLiU, serif',
  mono: '"SF Mono", "JetBrains Mono", Menlo, Consolas, "Noto Sans Mono CJK TC", monospace',
};

export const colors: readonly ColorToken[] = [
  { name: "surface-page", light: "#fbf8f1", dark: "#131a16", usage: "Window background. The paper the person and the agent read on." },
  { name: "surface-raised", light: "#ffffff", dark: "#1a231e", usage: "Panels, cards, inputs and popovers that sit on the page." },
  { name: "surface-sunken", light: "#f3eee2", dark: "#0e1411", usage: "Sidebars, toolbars and wells behind raised content." },
  { name: "surface-hover", light: "#f0eadb", dark: "#202a24", usage: "Row and quiet-button hover." },
  { name: "surface-selected", light: "#e8efe2", dark: "#22302a", usage: "Selected list row. Pair with ink or ink-muted." },
  { name: "line", light: "#e3dccb", dark: "#2a3530", usage: "Hairline dividers between rows and panels. Decorative only." },
  { name: "line-strong", light: "#8f866f", dark: "#6a7a70", usage: "Borders of inputs and secondary buttons. 3:1 on every surface." },
  { name: "ink", light: "#1c2621", dark: "#eeeadf", usage: "Body text and titles on every surface." },
  { name: "ink-muted", light: "#575f59", dark: "#aeb5ad", usage: "Secondary text: authors, venue, hints. 4.5:1 on every surface." },
  { name: "ink-faint", light: "#6b726c", dark: "#929a92", usage: "Counts and timestamps on surface-page and surface-raised only." },
  { name: "brand", light: "#1f3b2d", dark: "#a9cc95", usage: "Primary button fill and links. Deep green from the icon tile; leaf green in dark." },
  { name: "brand-hover", light: "#2b4d3b", dark: "#bcd9aa", usage: "Primary button hover." },
  { name: "on-brand", light: "#faf6ec", dark: "#10201a", usage: "Text and icons on brand." },
  { name: "person", light: "#f2b705", dark: "#f2b705", usage: "The person's flower: avatar dot, person highlight marker. Never text." },
  { name: "person-ink", light: "#7a5600", dark: "#f5c842", usage: "Text that names the person's work, such as a count of their highlights." },
  { name: "person-soft", light: "#fcefc2", dark: "#3a3113", usage: "Background of person tags and the person's selected highlight." },
  { name: "agent", light: "#1f3b2d", dark: "#faf6ec", usage: "The agent's flower: avatar dot and agent marker. Deep green on light, ivory on dark." },
  { name: "agent-ink", light: "#1f3b2d", dark: "#f2eee2", usage: "Text that names the agent's work." },
  { name: "agent-soft", light: "#e4edde", dark: "#21302a", usage: "Background of agent output, confirmed or waiting." },
  { name: "agent-line", light: "#4f7a40", dark: "#8db577", usage: "Dashed border of agent output that waits for a person to confirm it." },
  { name: "success-ink", light: "#2e6b2a", dark: "#8fcb86", usage: "Confirmed state text." },
  { name: "success-soft", light: "#e3f0df", dark: "#1d3320", usage: "Confirmed state background." },
  { name: "danger-ink", light: "#a8261e", dark: "#ff8a80", usage: "Errors, rejected agent output and destructive buttons." },
  { name: "danger-soft", light: "#fbe6e2", dark: "#3d1f1c", usage: "Error message background." },
  { name: "focus-ring", light: "#1f3b2d", dark: "#f2b705", usage: "2 px keyboard focus outline, 2 px from the element." },
  { name: "anno-gold", light: "#f2b705", dark: "#f2b705", usage: "Default highlight colour, the person's kōwhai gold." },
  { name: "anno-red", light: "#ff6666", dark: "#ff6666", usage: "Highlight colour: disagree or problem." },
  { name: "anno-green", light: "#5fb236", dark: "#5fb236", usage: "Highlight colour: method or result." },
  { name: "anno-blue", light: "#2ea8e5", dark: "#2ea8e5", usage: "Highlight colour: definition or background." },
  { name: "anno-purple", light: "#a28ae5", dark: "#a28ae5", usage: "Highlight colour: idea to follow up." },
  { name: "anno-gray", light: "#aaaaaa", dark: "#aaaaaa", usage: "Highlight colour: neutral." },
];

export const spacing: readonly LengthToken[] = [
  { name: "space-1", value: "4px", usage: "Gap between an icon and its label." },
  { name: "space-2", value: "8px", usage: "Gap between buttons and between tags." },
  { name: "space-3", value: "12px", usage: "Row padding and control padding." },
  { name: "space-4", value: "16px", usage: "Panel padding." },
  { name: "space-5", value: "24px", usage: "Gap between sections in a panel." },
  { name: "space-6", value: "32px", usage: "Page margins and empty-state padding." },
  { name: "space-7", value: "48px", usage: "Large empty-state spacing." },
];

export const radii: readonly LengthToken[] = [
  { name: "radius-sm", value: "4px", usage: "Tags, highlight swatches, checkboxes." },
  { name: "radius-md", value: "6px", usage: "Buttons, inputs, list rows." },
  { name: "radius-lg", value: "10px", usage: "Cards, panels and popovers." },
  { name: "radius-pill", value: "999px", usage: "Avatar dots and count pills." },
];

export const sizes: readonly LengthToken[] = [
  { name: "control-sm", value: "28px", usage: "Height of compact buttons and toolbar controls." },
  { name: "control-md", value: "32px", usage: "Height of buttons and inputs." },
  { name: "rail-width", value: "48px", usage: "Icon rail on the far left that moves between sections." },
  { name: "folder-column-width", value: "232px", usage: "Folders column beside the library list." },
  { name: "panel-width", value: "320px", usage: "Annotation, review and chat side panel width." },
  { name: "reader-panel-width", value: "288px", usage: "Annotation panel beside the PDF, narrower so the reader's toolbar fits." },
];

export const textStyles: readonly TextStyle[] = [
  { name: "text-display", family: "sans", fontSize: "28px", lineHeight: "36px", fontWeight: 600, letterSpacing: "-0.01em", usage: "Empty states and first-run screens." },
  { name: "text-title", family: "sans", fontSize: "20px", lineHeight: "28px", fontWeight: 600, usage: "Pane titles." },
  { name: "text-heading", family: "sans", fontSize: "15px", lineHeight: "22px", fontWeight: 600, usage: "Section headings inside a pane." },
  { name: "text-body", family: "sans", fontSize: "14px", lineHeight: "22px", fontWeight: 400, usage: "Default UI and reading text. 22 px leading keeps Chinese readable." },
  { name: "text-body-strong", family: "sans", fontSize: "14px", lineHeight: "22px", fontWeight: 600, usage: "Button labels and emphasis." },
  { name: "text-small", family: "sans", fontSize: "12px", lineHeight: "18px", fontWeight: 400, usage: "Authors, venue, counts and hints." },
  { name: "text-label", family: "sans", fontSize: "12px", lineHeight: "16px", fontWeight: 600, letterSpacing: "0.02em", usage: "Tags, badges and field labels." },
  { name: "text-paper-title", family: "serif", fontSize: "16px", lineHeight: "24px", fontWeight: 600, usage: "Paper titles in lists and the reader header." },
  { name: "text-quote", family: "serif", fontSize: "15px", lineHeight: "24px", fontWeight: 400, usage: "Quoted passages from a paper." },
  { name: "text-mono", family: "mono", fontSize: "12px", lineHeight: "18px", fontWeight: 400, usage: "DOIs, arXiv ids and file names." },
];

export const shadows: readonly ColorToken[] = [
  { name: "shadow-popover", light: "0 8px 24px rgba(28, 38, 33, 0.14), 0 1px 2px rgba(28, 38, 33, 0.08)", dark: "0 8px 24px rgba(0, 0, 0, 0.5), 0 1px 2px rgba(0, 0, 0, 0.4)", usage: "Menus and popovers only. Panels use line, not shadow." },
];

export const annotationColors = ["anno-gold", "anno-red", "anno-green", "anno-blue", "anno-purple", "anno-gray"] as const;
export type AnnotationColor = (typeof annotationColors)[number];

function declarations(theme: ThemeId): string {
  return [...colors, ...shadows].map((token) => `  --${token.name}: ${token[theme]};`).join("\n");
}

function lengths(): string {
  const families = Object.entries(fontFamilies).map(([key, stack]) => `  --font-${key}: ${stack};`);
  return [...spacing, ...radii, ...sizes].map((token) => `  --${token.name}: ${token.value};`).concat(families).join("\n");
}

function textClass(style: TextStyle): string {
  const tracking = style.letterSpacing === undefined ? "" : `\n  letter-spacing: ${style.letterSpacing};`;
  return `.${style.name} {\n  font-family: var(--font-${style.family});\n  font-size: ${style.fontSize};\n  line-height: ${style.lineHeight};\n  font-weight: ${style.fontWeight};${tracking}\n}`;
}

export function tokensCss(): string {
  return [
    `:root {\n  color-scheme: light dark;\n${lengths()}\n}`,
    `:root,\n[data-theme="light"] {\n  color-scheme: light;\n${declarations("light")}\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {\n    color-scheme: dark;\n${declarations("dark").replaceAll("\n", "\n  ").replace(/^/, "  ")}\n  }\n}`,
    `[data-theme="dark"] {\n  color-scheme: dark;\n${declarations("dark")}\n}`,
    ...textStyles.map(textClass),
  ].join("\n\n");
}
