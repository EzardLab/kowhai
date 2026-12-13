import { readFileSync } from "node:fs";

export function App() {
  const readme = readFileSync("README.md", "utf8");
  return (
    <main data-testid="app-root">
      <h1>Kowhai</h1>
      <p>
        Running on <span data-testid="platform">{window.kowhai.platform}</span>
      </p>
      <p>README has {readme.length} characters</p>
    </main>
  );
}
