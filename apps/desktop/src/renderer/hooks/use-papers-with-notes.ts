import { useEffect, useState } from "react";
import { RendererMirror } from "../notes/mirror";
import { papersWithNotes } from "../notes/notes-model";

const none: ReadonlySet<string> = new Set();

function sameIds(one: ReadonlySet<string>, other: ReadonlySet<string>): boolean {
  return one.size === other.size && [...one].every((id) => other.has(id));
}

export function usePapersWithNotes(): ReadonlySet<string> {
  const [noted, setNoted] = useState(none);

  useEffect(() => {
    const mirror = new RendererMirror(window.kowhai.libraryDoc, () => undefined);
    const unsubscribe = mirror.onChange(() => {
      const next = papersWithNotes(mirror.library);
      setNoted((current) => (sameIds(current, next) ? current : next));
    });
    mirror.start().catch(() => {
      setNoted(none);
    });
    return () => {
      unsubscribe();
      mirror.dispose();
    };
  }, []);

  return noted;
}
