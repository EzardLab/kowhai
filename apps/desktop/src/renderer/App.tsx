export function App() {
  return (
    <main data-testid="app-root">
      <h1>Kowhai</h1>
      <p>
        Running on <span data-testid="platform">{window.kowhai.platform}</span>
      </p>
      <p>
        Version <span data-testid="app-version">{window.kowhai.version}</span>
      </p>
    </main>
  );
}
