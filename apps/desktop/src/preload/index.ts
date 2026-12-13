import { contextBridge } from "electron";
import type { KowhaiBridge } from "../shared/bridge";

const versionFlag = "--kowhai-version=";

function readVersion(argv: readonly string[]): string {
  const version = argv.find((arg) => arg.startsWith(versionFlag))?.slice(versionFlag.length);
  if (version === undefined || version === "") {
    throw new Error(`Missing ${versionFlag} argument; main must pass app.getVersion() through additionalArguments`);
  }
  return version;
}

const bridge: KowhaiBridge = {
  platform: process.platform,
  version: readVersion(process.argv),
};

contextBridge.exposeInMainWorld("kowhai", bridge);
