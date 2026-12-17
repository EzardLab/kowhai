import type { ReactNode } from "react";

export type NavSection = "library" | "work" | "end";

export const navSections: readonly NavSection[] = ["library", "work", "end"];

export interface ViewContext {
  readonly navigate: (viewId: string) => void;
}

export interface AppView {
  readonly id: string;
  readonly label: string;
  readonly section: NavSection;
  readonly order: number;
  readonly detail?: string;
  readonly icon?: string;
  readonly render: (context: ViewContext) => ReactNode;
}

export const builtInViewIds: readonly string[] = ["library", "reader", "sync", "design"];

const viewIdPattern = /^[a-z][a-z0-9-]*$/;

export function collectViews(modules: Readonly<Record<string, { readonly view?: AppView }>>): readonly AppView[] {
  const taken = new Set(builtInViewIds);
  const views: AppView[] = [];
  for (const [path, module] of Object.entries(modules)) {
    const { view } = module;
    if (view === undefined) {
      throw new Error(`${path} does not export \`view\``);
    }
    if (!viewIdPattern.test(view.id)) {
      throw new Error(`${path}: view id ${JSON.stringify(view.id)} must be one lowercase word (a-z, 0-9, -)`);
    }
    if (taken.has(view.id)) {
      throw new Error(`${path}: view id ${JSON.stringify(view.id)} is taken`);
    }
    taken.add(view.id);
    views.push(view);
  }
  return views.sort(
    (a, b) =>
      navSections.indexOf(a.section) - navSections.indexOf(b.section) || a.order - b.order || a.label.localeCompare(b.label),
  );
}
