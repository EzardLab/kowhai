import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";
import kowhai from "./tools/eslint-rules/src/index.js";

const jsonParse = {
  selector: "CallExpression[callee.object.name='JSON'][callee.property.name='parse']",
  message:
    "JSON.parse returns unchecked data. Use parseJson(schema, text) from @kowhai/core, or write a parse helper in a boundaries/ folder that validates with zod.",
};

const useEffectMessage =
  "useEffect is only allowed in apps/desktop/src/renderer/hooks/. Compute the value during render, do the work in an event handler, or write a named hook in renderer/hooks/.";
const useEffect = [
  { selector: "ImportSpecifier[imported.name='useEffect']", message: useEffectMessage },
  { selector: "MemberExpression[property.name='useEffect']", message: useEffectMessage },
];

const coreClockMessage =
  "packages/core must not read the clock or randomness. Take the time or the random value as a parameter so tests can replay it.";
const coreClock = [
  { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: coreClockMessage },
];

const restricted = (...entries) => ["error", ...entries];

export default tseslint.config(
  {
    ignores: ["**/node_modules/**", "**/.cloudflare/**", "**/out/**", "**/dist/**", "**/test-results/**", "**/playwright-report/**", "**/coverage/**", "packages/reader-bridge/public/**"],
  },
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: "off",
    },
    plugins: { kowhai },
    rules: {
      "kowhai/no-comments": "error",
    },
  },
  {
    files: ["**/*.{js,mjs}"],
    extends: [js.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    files: ["**/*.cjs"],
    extends: [js.configs.recommended],
    languageOptions: {
      sourceType: "commonjs",
      globals: globals.node,
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "no-restricted-syntax": restricted(jsonParse, ...useEffect),
    },
  },
  {
    files: ["apps/desktop/src/renderer/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    files: ["**/boundaries/**/*.ts"],
    rules: {
      "@typescript-eslint/consistent-type-assertions": "off",
      "no-restricted-syntax": restricted(...useEffect),
    },
  },
  {
    files: ["apps/desktop/src/renderer/hooks/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": restricted(jsonParse),
    },
  },
  {
    files: ["apps/desktop/src/main/**/*.ts"],
    ignores: ["apps/desktop/src/main/pdf-worker-process.ts", "apps/desktop/src/main/pdf-worker-handler.ts", "apps/desktop/src/main/testing/**", "**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["pdfjs-dist", "pdfjs-dist/*", "@kowhai/agent-runner/pdf-pages", "**/pdf-worker-handler"],
              message:
                "Electron main never parses a PDF in its own process. Read PDFs through PdfParseClient (pdf-parse-client.ts), which runs pdf.js in the PDF worker utility process (decision 0037).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/core/src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-syntax": restricted(jsonParse, ...useEffect, ...coreClock),
      "no-restricted-properties": [
        "error",
        { object: "Date", property: "now", message: coreClockMessage },
        { object: "Math", property: "random", message: coreClockMessage },
        { object: "performance", property: "now", message: coreClockMessage },
        { object: "crypto", property: "randomUUID", message: coreClockMessage },
        { object: "crypto", property: "getRandomValues", message: coreClockMessage },
      ],
      "no-restricted-globals": [
        "error",
        ...["fetch", "XMLHttpRequest", "WebSocket", "setTimeout", "setInterval", "setImmediate", "process", "require", "Buffer"].map((name) => ({
          name,
          message: `packages/core has no network, files, timers or process access, so it cannot use ${name}. Do this in packages/sync, packages/agent-runner or apps/desktop/src/main and pass the result into core.`,
        })),
      ],
    },
  },
  {
    files: ["packages/core/src/**/boundaries/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-syntax": restricted(...useEffect, ...coreClock),
    },
  },
);
