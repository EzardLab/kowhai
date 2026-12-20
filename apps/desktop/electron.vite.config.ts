import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "electron-vite";

const builtEnv = (name: string): string => JSON.stringify(process.env[name] ?? "");

export default defineConfig({
  main: {
    define: {
      __KOWHAI_GOOGLE_OAUTH_CLIENT_ID__: builtEnv("GOOGLE_OAUTH_CLIENT_ID"),
      __KOWHAI_GOOGLE_OAUTH_CLIENT_SECRET__: builtEnv("GOOGLE_OAUTH_CLIENT_SECRET"),
    },
    build: {
      externalizeDeps: false,
      rolldownOptions: {
        input: {
          index: resolve(__dirname, "src/main/index.ts"),
          "library-command": resolve(__dirname, "../../tools/library-cli/src/agent.ts"),
          "pdf-worker": resolve(__dirname, "src/main/pdf-worker-process.ts"),
        },
      },
    },
  },
  preload: {},
  renderer: {
    plugins: [react()],
    publicDir: resolve(__dirname, "../../packages/reader-bridge/public"),
  },
});
