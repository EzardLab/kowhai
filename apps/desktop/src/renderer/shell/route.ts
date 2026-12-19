export type Screen = string;

export interface Route {
  readonly screen: Screen;
  readonly sample: boolean;
}

const screenPaths: ReadonlyMap<string, Screen> = new Map([
  ["", "library"],
  ["/library", "library"],
  ["/reader", "reader"],
  ["/sync", "sync"],
  ["/review", "tasks"],
  ["design", "design"],
]);

export function parseRoute(hash: string, viewIds: readonly string[] = []): Route {
  const [path = "", query] = hash.replace(/^#/, "").split("?", 2);
  const registered = path.startsWith("/") && viewIds.includes(path.slice(1)) ? path.slice(1) : undefined;
  const screen = screenPaths.get(path) ?? registered ?? "library";
  return { screen, sample: screen === "library" && query === "sample" };
}

export function routeHash(route: Route): string {
  if (route.screen === "design") {
    return "#design";
  }
  return `#/${route.screen}${route.sample ? "?sample" : ""}`;
}
