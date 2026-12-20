import { afterEach, expect, it } from "vitest";

const names = ["fetch", "WebSocket", "EventSource", "XMLHttpRequest"];
const saved = names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);

afterEach(() => {
  for (const [name, descriptor] of saved) {
    if (descriptor !== undefined) {
      Object.defineProperty(globalThis, name, descriptor);
    }
  }
});

it("removes the network functions before anything else in the PDF worker loads", async () => {
  expect(Reflect.get(globalThis, "fetch")).toBeDefined();
  const { removedNetworkGlobals } = await import("./pdf-worker-offline");
  expect([...removedNetworkGlobals]).toEqual(names);
  for (const name of removedNetworkGlobals) {
    expect(Reflect.get(globalThis, name)).toBeUndefined();
  }
});
