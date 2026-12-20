import { withOrigin } from "@kowhai/core";
import { sha256Of } from "@kowhai/sync";
import type { LibraryHost } from "../library-host";
import type { PersonWrite } from "../undo-history";

export function actingAs(host: LibraryHost, origin: PersonWrite): LibraryHost {
  const library = withOrigin(host.library, origin);
  const savePaperFile = async (content: Uint8Array): Promise<string> => {
    const known = await host.paperFiles.has(sha256Of(content));
    const sha256 = await host.savePaperFile(content);
    if (!known) {
      origin.savedNewFile(sha256);
    }
    return sha256;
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
