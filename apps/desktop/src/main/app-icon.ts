import { join } from "node:path";

export function appIconPath(appDir: string): string {
  return join(appDir, "build", "icon.png");
}
