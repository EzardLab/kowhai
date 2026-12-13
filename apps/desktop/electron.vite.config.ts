import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "electron-vite";

const workspacePackages = ["@kowhai/core", "@kowhai/sync", "@kowhai/agent-runner", "@kowhai/reader-bridge", "@kowhai/versions"];

const builtEnv = (name: string): string => JSON.stringify(process.env[name] ?? "");

export default defineConfig({
  main: {
    define: {
      __KOWHAI_GOOGLE_OAUTH_CLIENT_ID__: builtEnv("GOOGLE_OAUTH_CLIENT_ID"),
      __KOWHAI_GOOGLE_OAUTH_CLIENT_SECRET__: builtEnv("GOOGLE_OAUTH_CLIENT_SECRET"),
    },
    build: {
      externalizeDeps: { exclude: workspacePackages },
    },
  },
  preload: {},
  renderer: {
    plugins: [react()],
    publicDir: resolve(__dirname, "../../packages/reader-bridge/public"),
  },
});
