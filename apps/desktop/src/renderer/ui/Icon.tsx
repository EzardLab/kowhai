interface IconShape {
  readonly path: string;
  readonly weight?: number;
}

export const iconShapes = {
  bold: { path: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z", weight: 2.2 },
  italic: { path: "M10 5h8M6 19h8M14.5 5l-5 14" },
  heading: { path: "M6 5v14M16 5v14M6 12h10M19 12.5l2-1.5v8" },
  bullets: { path: "M10 6h10M10 12h10M10 18h10M4 5h2v2H4zM4 11h2v2H4zM4 17h2v2H4z" },
  pageSingle: { path: "M7 4h10v16H7z" },
  pageDouble: { path: "M3 5h8v14H3zM13 5h8v14h-8z" },
  viewOptions: { path: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4" },
  readingMode: { path: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" },
  panelRight: { path: "M4 5h16v14H4zM15 5v14" },
  goTo: { path: "M5 12h13M13 6l6 6-6 6" },
  trash: { path: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" },
  close: { path: "M6 6l12 12M18 6L6 18" },
  pin: { path: "M9 4h6M10 4v5l-3 4h10l-3-4V4M12 13v7" },
  collapseLeft: { path: "M11 17l-5-5 5-5M18 17l-5-5 5-5" },
  chevronRight: { path: "M9 6l6 6-6 6" },
  chevronDown: { path: "M6 9l6 6 6-6" },
  more: { path: "M5 12h.01M12 12h.01M19 12h.01", weight: 3 },
  plus: { path: "M12 5v14M5 12h14" },
  refresh: { path: "M19.5 11a7.5 7.5 0 0 0-13.6-3.5M4.5 13a7.5 7.5 0 0 0 13.6 3.5M6 3.5v4h4M18 20.5v-4h-4" },
  quote: { path: "M10 7H5v5h4c0 3-1.5 4.5-4 5M20 7h-5v5h4c0 3-1.5 4.5-4 5" },
  ask: { path: "M4 5h16v11h-9l-4 4v-4H4zM9 9.5a3 3 0 1 1 3 2.5v1M12 15h.01" },
  note: { path: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h4" },
  folder: { path: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" },
  copy: { path: "M9 9h11v11H9zM15 9V4H4v11h5" },
} as const satisfies Readonly<Record<string, IconShape>>;

export type IconName = keyof typeof iconShapes;

export function isIconName(name: string): name is IconName {
  return Object.hasOwn(iconShapes, name);
}

export interface IconProps {
  readonly name: IconName;
  readonly size?: number;
  readonly className?: string;
}

export function Icon({ name, size = 16, className }: IconProps) {
  const shape: IconShape = iconShapes[name];
  return (
    <svg
      className={className === undefined ? "k-icon" : `k-icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={shape.weight ?? 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={shape.path} />
    </svg>
  );
}
