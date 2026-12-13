import { contextBridge } from "electron";
import type { KowhaiBridge } from "../shared/bridge";

const bridge: KowhaiBridge = {
  platform: process.platform,
};

contextBridge.exposeInMainWorld("kowhai", bridge);
