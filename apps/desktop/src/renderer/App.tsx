import { useCallback, useState } from "react";
import icon from "./assets/kowhai-icon-small.svg";
import { DesignGallery } from "./DesignGallery";
import { useLibraryNote } from "./hooks/use-library-note";
import { useLibraryPapers } from "./hooks/use-library-papers";
import { CollectionNav } from "./library/CollectionNav";
import { collectionPath } from "./library/collections";
import { LibraryScreen } from "./library/LibraryScreen";
import { PaperFolderActions } from "./library/PaperFolderActions";
import { sampleLibrary as sampleData, samplePapers } from "./library/sample-library";
import { readerOpens } from "./reader/reader-open";
import { ReaderScreen } from "./reader/ReaderScreen";
import type { Route, Screen } from "./shell/route";
import { useRoute } from "./hooks/use-route";
import type { AppView, NavSection } from "./shell/view-registry";
import { registeredViews } from "./shell/views";
import { shortSync } from "./sync/sync-status";
import { SyncScreen } from "./sync/SyncScreen";

const viewIds = registeredViews.map((view) => view.id);

function viewsIn(section: NavSection): readonly AppView[] {
  return registeredViews.filter((view) => view.section === section);
}

function crumb(screen: Screen, pdfName: string | null): string {
  switch (screen) {
    case "library":
      return "書庫";
    case "reader":
      return pdfName === null ? "閱讀器" : `閱讀器 / ${pdfName}`;
    case "sync":
      return "同步";
    case "design":
      return "設計系統";
    default:
      return registeredViews.find((view) => view.id === screen)?.label ?? "書庫";
  }
}

function NavItem(props: {
  readonly testId: string;
  readonly active: boolean;
  readonly label: string;
  readonly detail?: string;
  readonly onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={props.active ? "nav-item nav-item-active" : "nav-item"}
      aria-current={props.active ? "page" : undefined}
      data-testid={props.testId}
      onClick={props.onSelect}
    >
      <span className="nav-item-label">{props.label}</span>
      {props.detail === undefined ? null : <span className="nav-item-detail">{props.detail}</span>}
    </button>
  );
}

export function App() {
  const [route, navigate] = useRoute(viewIds);
  const library = useLibraryNote();
  const realLibrary = useLibraryPapers();
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [readerReading, setReaderReading] = useState(false);
  const onReadingChange = useCallback((reading: boolean) => {
    setReaderReading(reading);
  }, []);
  const [sampleLibrary, setSampleLibrary] = useState(route.sample);
  if (route.sample && !sampleLibrary) {
    setSampleLibrary(true);
  }
  const papers = sampleLibrary ? samplePapers : realLibrary.papers;
  const collections = sampleLibrary ? sampleData.collections : realLibrary.collections;
  const [chosenCollectionId, setCollectionId] = useState<string | null>(null);
  const collection = collections.find((found) => found.id === chosenCollectionId);
  const collectionId = collection?.id ?? null;
  const shownPapers = collection === undefined ? papers : papers.filter((paper) => collection.paperIds.includes(paper.id));
  const go = (screen: Screen) => {
    const next: Route = { screen, sample: screen === "library" && sampleLibrary };
    navigate(next);
  };
  const viewNav = (section: NavSection) =>
    viewsIn(section).map((view) => (
      <NavItem
        key={view.id}
        testId={`nav-${view.id}`}
        active={route.screen === view.id}
        label={view.label}
        {...(view.detail === undefined ? {} : { detail: view.detail })}
        onSelect={() => {
          go(view.id);
        }}
      />
    ));
  const activeView = registeredViews.find((view) => view.id === route.screen);
  const libraryScreen = (
    <LibraryScreen
      key={collectionId ?? "all"}
      papers={shownPapers}
      {...(collectionId === null ? {} : { collectionName: collectionPath(collections, collectionId).join(" / ") })}
      loadError={sampleLibrary ? null : realLibrary.error}
      onOpenReader={() => {
        go("reader");
      }}
      onOpenPaper={(paper) => {
        if (!sampleLibrary) {
          readerOpens.request({ paperId: paper.id });
        }
        go("reader");
      }}
    />
  );

  return (
    <div className="app" data-testid="app-root" data-screen={route.screen}>
      <header className="app-bar">
        <img src={icon} alt="" width={24} height={24} />
        <span className="app-bar-name">Kowhai</span>
        <span className="app-bar-crumb" data-testid="app-crumb">
          {crumb(route.screen, pdfName)}
        </span>
        <div className="app-bar-end">
          <button
            type="button"
            className="app-bar-sync"
            data-testid="app-sync-status"
            data-state={library.status?.state ?? "loading"}
            onClick={() => {
              go("sync");
            }}
          >
            {shortSync(library.status)}
          </button>
          <span className="app-bar-build">
            <span data-testid="platform">{window.kowhai.platform}</span> · v<span data-testid="app-version">{window.kowhai.version}</span>
          </span>
        </div>
      </header>
      <div className="app-body">
        <nav className="app-nav" aria-label="主要" data-testid="app-nav" hidden={route.screen === "reader" && readerReading}>
          <p className="text-label app-nav-label">書庫</p>
          <NavItem
            testId="nav-library"
            active={route.screen === "library" && collectionId === null}
            label="全部論文"
            detail={String(papers.length)}
            onSelect={() => {
              setCollectionId(null);
              go("library");
            }}
          />
          <NavItem
            testId="nav-reader"
            active={route.screen === "reader"}
            label="閱讀器"
            {...(pdfName === null ? {} : { detail: "1 篇開著" })}
            onSelect={() => {
              go("reader");
            }}
          />
          {viewNav("library")}
          {viewsIn("work").length === 0 ? null : <p className="text-label app-nav-label">工作</p>}
          {viewNav("work")}
          <p className="text-label app-nav-label">資料夾</p>
          <CollectionNav
            collections={collections}
            selectedId={route.screen === "library" ? collectionId : null}
            onSelect={(id) => {
              setCollectionId(id);
              go("library");
            }}
            {...(sampleLibrary ? {} : { onChange: window.kowhai.library.changeCollection })}
          />
          <div className="app-nav-end">
            {viewNav("end")}
            <NavItem
              testId="nav-sync"
              active={route.screen === "sync"}
              label="同步"
              detail={shortSync(library.status)}
              onSelect={() => {
                go("sync");
              }}
            />
          </div>
        </nav>
        <main className="app-main">
          {route.screen !== "library" ? null : sampleLibrary ? (
            libraryScreen
          ) : (
            <PaperFolderActions collections={collections} viewingId={collectionId} onChange={window.kowhai.library.changeCollection}>
              {libraryScreen}
            </PaperFolderActions>
          )}
          {route.screen === "sync" ? <SyncScreen library={library} /> : null}
          {route.screen === "design" ? <DesignGallery /> : null}
          {activeView === undefined ? null : (
            <section className="screen" aria-label={activeView.label} data-testid={`view-${activeView.id}`}>
              {activeView.render({ navigate: go })}
            </section>
          )}
          <ReaderScreen hidden={route.screen !== "reader"} authorName="我" papersToReopen={sampleLibrary ? [] : realLibrary.papers} onOpened={setPdfName} onReadingChange={onReadingChange} />
        </main>
      </div>
    </div>
  );
}
