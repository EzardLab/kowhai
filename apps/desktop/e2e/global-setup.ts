import { execFileSync } from "node:child_process";

export default function globalSetup(): void {
  execFileSync(process.execPath, ["-e", "require('electron')"], { stdio: "inherit" });
}
