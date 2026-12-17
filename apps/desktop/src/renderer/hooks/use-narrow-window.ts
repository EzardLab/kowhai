import { useSyncExternalStore } from "react";

export const narrowWindowQuery = "(max-width: 959px)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(narrowWindowQuery);
  query.addEventListener("change", onChange);
  return () => {
    query.removeEventListener("change", onChange);
  };
}

function isNarrow(): boolean {
  return window.matchMedia(narrowWindowQuery).matches;
}

export function useNarrowWindow(): boolean {
  return useSyncExternalStore(subscribe, isNarrow);
}
