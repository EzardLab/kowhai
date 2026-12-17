import type { Library } from "@kowhai/core";
import { useEffect, useState } from "react";
import { RendererMirror } from "../notes/mirror";

export interface LibraryDoc {
  readonly library: Library | null;
  readonly revision: number;
  readonly error: string | null;
  readonly generation: number;
}

export function useLibraryDoc(): LibraryDoc {
  const [library, setLibrary] = useState<Library | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let active = true;
    const mirror = new RendererMirror(window.kowhai.libraryDoc, () => {
      if (active) {
        setError("剛才的編輯沒有存進書庫，已重新載入筆記。");
        setGeneration((current) => current + 1);
      }
    });
    const unsubscribe = mirror.onChange(() => {
      setRevision((current) => current + 1);
    });
    mirror.start().then(
      () => {
        if (active) {
          setLibrary(mirror.library);
        }
      },
      (reason: unknown) => {
        if (active) {
          setError(String(reason));
        }
      },
    );
    return () => {
      active = false;
      setLibrary(null);
      unsubscribe();
      mirror.dispose();
    };
  }, [generation]);

  return { library, revision, error, generation };
}
