export const removedNetworkGlobals = ["fetch", "WebSocket", "EventSource", "XMLHttpRequest"] as const;

for (const name of removedNetworkGlobals) {
  Reflect.deleteProperty(globalThis, name);
}
