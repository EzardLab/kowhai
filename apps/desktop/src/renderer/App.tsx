import icon from "./assets/kowhai-icon-small.svg";
import { ReaderPane } from "./ReaderPane";
import { SyncPanel } from "./SyncPanel";

export function App() {
  return (
    <main data-testid="app-root">
      <header>
        <img src={icon} alt="" width={24} height={24} />
        <h1>Kowhai</h1>
        <p>
          Running on <span data-testid="platform">{window.kowhai.platform}</span>, version{" "}
          <span data-testid="app-version">{window.kowhai.version}</span>
        </p>
      </header>
      <SyncPanel />
      <ReaderPane />
    </main>
  );
}
