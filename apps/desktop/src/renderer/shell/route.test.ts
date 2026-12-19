import { describe, expect, it } from "vitest";
import { parseRoute, routeHash } from "./route";

describe("parseRoute", () => {
  it("opens the library when there is no hash", () => {
    expect(parseRoute("")).toEqual({ screen: "library", sample: false });
    expect(parseRoute("#")).toEqual({ screen: "library", sample: false });
  });

  it("reads each screen", () => {
    expect(parseRoute("#/library")).toEqual({ screen: "library", sample: false });
    expect(parseRoute("#/reader")).toEqual({ screen: "reader", sample: false });
    expect(parseRoute("#/sync")).toEqual({ screen: "sync", sample: false });
    expect(parseRoute("#design")).toEqual({ screen: "design", sample: false });
  });

  it("opens 任務 at the old address of 待確認", () => {
    expect(parseRoute("#/review", ["tasks"])).toEqual({ screen: "tasks", sample: false });
  });

  it("reads the sample library", () => {
    expect(parseRoute("#/library?sample")).toEqual({ screen: "library", sample: true });
  });

  it("falls back to the library for anything it does not know", () => {
    expect(parseRoute("#/nowhere")).toEqual({ screen: "library", sample: false });
    expect(parseRoute("#constructor")).toEqual({ screen: "library", sample: false });
    expect(parseRoute("#/reader?sample")).toEqual({ screen: "reader", sample: false });
  });
});

describe("registered views", () => {
  it("opens a registered view by its id and nothing else", () => {
    expect(parseRoute("#/import", ["import"])).toEqual({ screen: "import", sample: false });
    expect(parseRoute("#/import")).toEqual({ screen: "library", sample: false });
    expect(parseRoute("#import", ["import"])).toEqual({ screen: "library", sample: false });
    expect(routeHash({ screen: "import", sample: false })).toBe("#/import");
  });
});

describe("routeHash", () => {
  it("round-trips every route", () => {
    for (const route of [
      { screen: "library", sample: false },
      { screen: "library", sample: true },
      { screen: "reader", sample: false },
      { screen: "sync", sample: false },
      { screen: "design", sample: false },
    ] as const) {
      expect(parseRoute(routeHash(route))).toEqual(route);
    }
  });
});
