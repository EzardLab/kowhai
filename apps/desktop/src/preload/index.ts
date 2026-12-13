import { contextBridge, ipcRenderer } from "electron";
import { ipcChannels, isAgentSelfTestResult, type AgentSelfTestResult, type KowhaiBridge } from "../shared/bridge";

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
  agent: {
    selfTest: async (): Promise<AgentSelfTestResult> => {
      const value: unknown = await ipcRenderer.invoke(ipcChannels.agentSelfTest);
      if (!isAgentSelfTestResult(value)) {
        throw new Error("Main returned an unexpected agent self-test result");
      }
      return value;
    },
  },
};

contextBridge.exposeInMainWorld("kowhai", bridge);
