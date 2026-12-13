import { collectViews, type AppView } from "./view-registry";

export const registeredViews: readonly AppView[] = collectViews(
  import.meta.glob<{ readonly view?: AppView }>("../*/view.tsx", { eager: true }),
);
