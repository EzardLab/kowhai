import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "electron-vite";

const workspacePackages = ["@kowhai/core", "@kowhai/sync", "@kowhai/agent-runner", "@kowhai/reader-bridge"];

export default defineConfig({
  main: {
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
