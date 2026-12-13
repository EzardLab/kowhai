import react from "@vitejs/plugin-react";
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
  },
});
