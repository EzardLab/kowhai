import { withOrigin } from "@kowhai/core";
import type { LibraryHost } from "../library-host";
import type { PersonWrite } from "../undo-history";

export function actingAs(host: LibraryHost, origin: PersonWrite): LibraryHost {
  const library = withOrigin(host.library, origin);
  const savePaperFile = async (content: Uint8Array): Promise<string> => {
    const saved = await host.savePaperFileNoting(content);
    if (saved.added) {
      origin.savedNewFile(saved.sha256, saved.savedAs);
    }
    return saved.sha256;
  };
  return new Proxy(host, {
    get(target, key): unknown {
      if (key === "library") {
        return library;
      }
      if (key === "savePaperFile") {
        return savePaperFile;
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  });
}
