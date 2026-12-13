import { useCallback, useEffect, useState } from "react";
import { parseRoute, routeHash, type Route } from "../shell/route";

export function useRoute(viewIds: readonly string[]): readonly [Route, (next: Route) => void] {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash, viewIds));

  useEffect(() => {
    const follow = () => {
      setRoute(parseRoute(window.location.hash, viewIds));
    };
    window.addEventListener("hashchange", follow);
    return () => {
      window.removeEventListener("hashchange", follow);
    };
  }, [viewIds]);

  const navigate = useCallback((next: Route) => {
    window.location.hash = routeHash(next);
  }, []);

  return [route, navigate];
}
