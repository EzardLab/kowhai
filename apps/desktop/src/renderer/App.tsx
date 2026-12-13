export function App() {
  return (
    <main data-testid="app-root">
      <h1>Kowhai</h1>
      <p>
        Running on <span data-testid="platform">{window.kowhai.platform}</span>
      </p>
    </main>
  );
}
