import { useCallback, useRef, useState } from "react";
import { AgentPanel } from "./agent-panel/AgentPanel";
import icon from "./assets/kowhai-icon-small.svg";
import { DesignGallery } from "./DesignGallery";
import { useDismiss } from "./hooks/use-dismiss";
import { useExtractClaims } from "./hooks/use-extract-claims";
import { useLibraryNote } from "./hooks/use-library-note";
import { useLibraryPapers } from "./hooks/use-library-papers";
import { useNarrowWindow } from "./hooks/use-narrow-window";
import { useRoute } from "./hooks/use-route";
import { useTasks } from "./hooks/use-tasks";
import { useWaitingCounts } from "./hooks/use-waiting-counts";
import { FolderColumn } from "./library/FolderColumn";
import { folderTitle, papersInFolder, shownFolder, unfiledCount, type LibraryFolder } from "./library/library-folder";
import { LibraryScreen } from "./library/LibraryScreen";
import { PaperFolderActions } from "./library/PaperFolderActions";
import { sampleLibrary as sampleData, samplePapers } from "./library/sample-library";
import { readerOpens } from "./reader/reader-open";
import { ReaderScreen } from "./reader/ReaderScreen";
import { AppRail, type RailState } from "./shell/AppRail";
import { lastPlace, reopenLastPaper } from "./shell/last-place";
import { libraryPress, railGroups, waitingState } from "./shell/rail";
import type { Route, Screen } from "./shell/route";
import { registeredViews } from "./shell/views";
import { shortSync } from "./sync/sync-status";
import { SyncScreen } from "./sync/SyncScreen";
import { railTasks } from "./tasks/tasks-view";
import { Icon } from "./ui";

const viewIds = registeredViews.map((view) => view.id);
const rail = railGroups(registeredViews);

function crumb(screen: Screen, pdfName: string | null, folder: string): string {
  switch (screen) {
    case "library":
      return `書庫 / ${folder}`;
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

export function App() {
  const [route, navigate] = useRoute(viewIds);
  const { tasks } = useTasks();
  const library = useLibraryNote();
  const realLibrary = useLibraryPapers();
  const claims = useExtractClaims();
  const waiting = useWaitingCounts();
  const narrow = useNarrowWindow();
  const [agentPanel, setAgentPanel] = useState<"unopened" | "shown" | "hidden">("unopened");
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [readerReading, setReaderReading] = useState(false);
  const onReadingChange = useCallback((reading: boolean) => {
    setReaderReading(reading);
  }, []);
  const onActivePaper = useCallback((paper: { readonly name: string; readonly paperId: string } | null) => {
    setPdfName(paper?.name ?? null);
    lastPlace.update({ paperId: paper?.paperId ?? null });
  }, []);
  const [sampleLibrary, setSampleLibrary] = useState(route.sample);
  if (route.sample && !sampleLibrary) {
    setSampleLibrary(true);
  }
  const papers = sampleLibrary ? samplePapers : realLibrary.papers;
  const collections = sampleLibrary ? sampleData.collections : realLibrary.collections;
  const [chosenFolder, setFolder] = useState<LibraryFolder>(() => lastPlace.current().folder);
  const folder = shownFolder(collections, chosenFolder);
  const folderName = folderTitle(collections, folder);
  const shownPapers = papersInFolder(papers, collections, folder);
  const [columnHidden, setColumnHidden] = useState(() => lastPlace.current().columnHidden);
  const hideColumn = (hidden: boolean) => {
    setColumnHidden(hidden);
    lastPlace.update({ columnHidden: hidden });
  };
  const [popoverOpen, setPopoverOpen] = useState(false);
  const peekRef = useRef<HTMLDivElement>(null);
  const onLibrary = route.screen === "library";
  const columnShown = onLibrary && !narrow && !columnHidden;
  const peekShown = onLibrary && !columnShown;
  const popoverShown = peekShown && popoverOpen;
  useDismiss(popoverShown, peekRef, () => {
    setPopoverOpen(false);
  });
  const changeCollection = sampleLibrary ? undefined : window.kowhai.library.changeCollection;
  const go = (screen: Screen) => {
    const next: Route = { screen, sample: screen === "library" && sampleLibrary };
    setPopoverOpen(false);
    lastPlace.update({ screen });
    navigate(next);
  };
  const pressRail = (id: string) => {
    if (id !== "library") {
      if (id === "reader" && pdfName === null) {
        reopenLastPaper();
      }
      go(id);
      return;
    }
    switch (libraryPress({ onLibrary, narrow })) {
      case "go":
        go("library");
        return;
      case "toggle-column":
        hideColumn(!columnHidden);
        setPopoverOpen(false);
        return;
      case "toggle-popover":
        setPopoverOpen(!popoverOpen);
    }
  };
  const pick = (next: LibraryFolder) => {
    setFolder(next);
    if (!sampleLibrary) {
      lastPlace.update({ folder: next });
    }
    setPopoverOpen(false);
    go("library");
  };
  const folderProps = {
    collections,
    paperCount: papers.length,
    unfiledCount: unfiledCount(papers, collections),
    folder,
    onPick: pick,
    ...(changeCollection === undefined ? {} : { onChange: changeCollection }),
  };
  const libraryTip = !onLibrary ? "全部論文與資料夾" : columnShown ? "再按一次收起資料夾" : "再按一次打開資料夾";
  const railStates: Record<string, RailState> = {
    tasks: railTasks(tasks ?? []),
    library: { tip: libraryTip },
    reader: pdfName === null ? {} : { tip: pdfName },
    sync: { tip: shortSync(library.status), dot: library.status?.state ?? "loading" },
    review: waitingState(waiting.review),
    "find-papers": waitingState(waiting.findPapers),
  };
  const collectionId = folder.kind === "collection" ? folder.id : null;
  const openReview = () => {
    go("review");
  };
  const libraryScreen = (
    <LibraryScreen
      key={folder.kind === "collection" ? folder.id : folder.kind}
      papers={shownPapers}
      {...(folder.kind === "all" ? {} : { collectionName: folderName })}
      {...(folder.kind === "unfiled" ? { emptyText: "每篇論文都在資料夾裡了。" } : {})}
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
      {...(sampleLibrary ? {} : { claims, onOpenReview: openReview })}
    />
  );
  const activeView = registeredViews.find((view) => view.id === route.screen);

  return (
    <div className="app" data-testid="app-root" data-screen={route.screen}>
      <header className="app-bar">
        <img src={icon} alt="" width={24} height={24} />
        <span className="app-bar-name">Kowhai</span>
        <span className="app-bar-crumb" data-testid="app-crumb">
          {crumb(route.screen, pdfName, folderName)}
        </span>
        <div className="app-bar-end">
          <button
            type="button"
            className="app-bar-sync"
            data-testid="agent-panel-toggle"
            aria-expanded={agentPanel === "shown"}
            onClick={() => {
              setAgentPanel(agentPanel === "shown" ? "hidden" : "shown");
            }}
          >
            AI 對話
          </button>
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
        <AppRail groups={rail} activeId={route.screen} states={railStates} hidden={route.screen === "reader" && readerReading} onPress={pressRail} />
        {columnShown ? (
          <FolderColumn
            variant="column"
            {...folderProps}
            onCollapse={() => {
              hideColumn(true);
            }}
          />
        ) : null}
        <main className="app-main">
          {onLibrary ? (
            <div className="library-stage" data-peek={peekShown}>
              {peekShown ? (
                <div className="folder-peek" ref={peekRef}>
                  <button
                    type="button"
                    className="folder-peek-button"
                    aria-expanded={popoverShown}
                    data-testid="folder-peek"
                    onClick={() => {
                      setPopoverOpen(!popoverOpen);
                    }}
                  >
                    <Icon name="folder" size={14} />
                    資料夾
                    <span className="folder-peek-current">{folderName}</span>
                  </button>
                  {popoverShown ? (
                    <FolderColumn
                      variant="popover"
                      {...folderProps}
                      {...(narrow
                        ? {}
                        : {
                            onPin: () => {
                              hideColumn(false);
                              setPopoverOpen(false);
                            },
                          })}
                    />
                  ) : null}
                </div>
              ) : null}
              {changeCollection === undefined ? (
                libraryScreen
              ) : (
                <PaperFolderActions collections={collections} viewingId={collectionId} onChange={changeCollection}>
                  {libraryScreen}
                </PaperFolderActions>
              )}
            </div>
          ) : null}
          {route.screen === "sync" ? <SyncScreen library={library} /> : null}
          {route.screen === "design" ? <DesignGallery /> : null}
          {activeView === undefined ? null : (
            <section className="screen" aria-label={activeView.label} data-testid={`view-${activeView.id}`}>
              {activeView.render({ navigate: go })}
            </section>
          )}
          <ReaderScreen hidden={route.screen !== "reader"} authorName="我" papersToReopen={sampleLibrary ? [] : realLibrary.papers} onActivePaper={onActivePaper} onReadingChange={onReadingChange} />
        </main>
        {agentPanel === "unopened" ? null : (
          <AgentPanel
            hidden={agentPanel === "hidden"}
            onHide={() => {
              setAgentPanel("hidden");
            }}
          />
        )}
      </div>
    </div>
  );
}
