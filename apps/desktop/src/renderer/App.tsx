import { useCallback, useRef, useState, type ChangeEvent } from "react";
import { AgentPanel } from "./agent-panel/AgentPanel";
import icon from "./assets/kowhai-icon-small.svg";
import { DesignGallery } from "./DesignGallery";
import { useAgentAskWaiting } from "./hooks/use-agent-ask";
import { useDismiss } from "./hooks/use-dismiss";
import { useExtractClaims } from "./hooks/use-extract-claims";
import { useLibraryNote } from "./hooks/use-library-note";
import { useLibraryPapers } from "./hooks/use-library-papers";
import { useNarrowWindow } from "./hooks/use-narrow-window";
import { usePapersWithNotes } from "./hooks/use-papers-with-notes";
import { useReaderTabs } from "./hooks/use-reader-tabs";
import { useSetReadingStatus } from "./hooks/use-reading-status";
import { useRoute } from "./hooks/use-route";
import { useShortcutSheet } from "./hooks/use-shortcut-sheet";
import { useTabKeys } from "./hooks/use-tab-keys";
import { useTasks } from "./hooks/use-tasks";
import { useUndo } from "./hooks/use-undo";
import { useWaitingCount } from "./hooks/use-waiting-count";
import { askedImport } from "./import/import-focus";
import type { ImportField } from "./library/first-run";
import { FolderColumn } from "./library/FolderColumn";
import { folderTitle, papersInFolder, shownFolder, unfiledCount, type LibraryFolder } from "./library/library-folder";
import { folderKey, freshView, viewOf } from "./library/library-view";
import { LibraryScreen } from "./library/LibraryScreen";
import { PaperFolderActions } from "./library/PaperFolderActions";
import { PdfDrop } from "./library/PdfDrop";
import { sampleLibrary as sampleData, samplePapers } from "./library/sample-library";
import { readerOpens } from "./reader/reader-open";
import { tabBeside } from "./reader/reader-tabs";
import { ReaderMessages } from "./reader/ReaderMessages";
import { ReaderScreen } from "./reader/ReaderScreen";
import { ReaderTabStrip } from "./reader/ReaderTabStrip";
import { SearchPalette } from "./search/SearchPalette";
import { AppRail, type RailState } from "./shell/AppRail";
import { lastPlace } from "./shell/last-place";
import { keepsAskedPlace, libraryPress, railGroups, railLabel } from "./shell/rail";
import type { Route, Screen } from "./shell/route";
import { ShortcutSheet } from "./shell/ShortcutSheet";
import { Toaster } from "./shell/Toaster";
import { registeredViews } from "./shell/views";
import { shortSync } from "./sync/sync-status";
import { SyncScreen } from "./sync/SyncScreen";
import { askedPlaces } from "./tasks/task-places";
import { railTasks } from "./tasks/tasks-view";
import { Icon } from "./ui";

const viewIds = registeredViews.map((view) => view.id);
const rail = railGroups(registeredViews);

export function App() {
  const [route, navigate] = useRoute(viewIds);
  const { tasks } = useTasks();
  const library = useLibraryNote();
  const realLibrary = useLibraryPapers();
  const claims = useExtractClaims();
  const waiting = useWaitingCount();
  const noted = usePapersWithNotes();
  const readingStatus = useSetReadingStatus();
  const narrow = useNarrowWindow();
  const [agentPanel, setAgentPanel] = useState<"unopened" | "shown" | "hidden">("unopened");
  const askWaiting = useAgentAskWaiting();
  if (askWaiting && agentPanel !== "shown") {
    setAgentPanel("shown");
  }
  const [readerReading, setReaderReading] = useState(false);
  const [shortcutsShown, setShortcutsShown] = useState(false);
  useShortcutSheet(() => {
    setShortcutsShown(true);
  });
  const onReadingChange = useCallback((reading: boolean) => {
    setReaderReading(reading);
  }, []);
  const [sampleLibrary, setSampleLibrary] = useState(route.sample);
  if (route.sample && !sampleLibrary) {
    setSampleLibrary(true);
  }
  const papers = sampleLibrary ? samplePapers : realLibrary.papers;
  const collections = sampleLibrary ? sampleData.collections : realLibrary.collections;
  const [chosenFolder, setFolder] = useState<LibraryFolder>(() => lastPlace.current().folder);
  const folder = shownFolder(collections, chosenFolder);
  const [savedView, setLibraryView] = useState(() => freshView(folder));
  const folderName = folderTitle(collections, folder);
  const shownPapers = papersInFolder(papers, collections, folder);
  const [columnHidden, setColumnHidden] = useState(() => lastPlace.current().columnHidden);
  const hideColumn = (hidden: boolean) => {
    setColumnHidden(hidden);
    lastPlace.update({ columnHidden: hidden });
  };
  const [popoverOpen, setPopoverOpen] = useState(false);
  const go = (screen: Screen) => {
    const next: Route = { screen, sample: screen === "library" && sampleLibrary };
    setPopoverOpen(false);
    lastPlace.update({ screen });
    navigate(next);
  };
  const [home, setHome] = useState<Screen>("library");
  if (route.screen !== "reader" && route.screen !== home) {
    setHome(route.screen);
  }
  const reader = useReaderTabs({
    onNotOpened: () => {
      go(home);
    },
    onShowReader: () => {
      go("reader");
    },
    onActivePaper: (paperId) => {
      lastPlace.update({ paperId });
    },
  });
  useUndo(window.kowhai.platform, reader.reload);
  const onReader = route.screen === "reader" && (reader.active !== undefined || reader.opening);
  const screen = route.screen === "reader" && !onReader ? home : route.screen;
  const closePaper = (paperId: string) => {
    reader.close(paperId, onReader);
    if (onReader && reader.tabs.tabs.length === 1) {
      go(home);
    }
  };
  const pressTabShortcut = useTabKeys(window.kowhai.platform, (shortcut) => {
    const shownId = onReader ? reader.tabs.activeId : null;
    if (shortcut === "close-tab") {
      if (shownId !== null) {
        closePaper(shownId);
      }
      return;
    }
    const next = tabBeside(reader.tabs, shownId, shortcut === "next-tab" ? 1 : -1);
    if (next === null) {
      go(home);
    } else {
      reader.select(next);
    }
  });
  const [toolSlot, setToolSlot] = useState<HTMLElement | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pickPdf = () => {
    fileInput.current?.click();
  };
  const choosePdf = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file !== undefined) {
      reader.openFile(file);
    }
    event.target.value = "";
  };
  const peekRef = useRef<HTMLDivElement>(null);
  const onLibrary = screen === "library";
  const columnShown = onLibrary && !narrow && !columnHidden;
  const peekShown = onLibrary && !columnShown;
  const popoverShown = peekShown && popoverOpen;
  useDismiss(popoverShown, peekRef, () => {
    setPopoverOpen(false);
  });
  const changeCollection = sampleLibrary ? undefined : window.kowhai.library.changeCollection;
  const pressRail = (id: string) => {
    if (id !== "library") {
      if (!keepsAskedPlace({ id, onReader, home })) {
        askedPlaces.drop();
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
    tasks: railTasks(tasks ?? [], waiting),
    library: { tip: libraryTip },
    sync: { tip: shortSync(library.status), dot: library.status?.state ?? "loading" },
  };
  const collectionId = folder.kind === "collection" ? folder.id : null;
  const openReview = (paperId: string) => {
    askedPlaces.request({ kind: "paper", paperId });
    go("tasks");
  };
  const libraryScreen = (
    <LibraryScreen
      key={folderKey(folder)}
      view={viewOf(savedView, folder)}
      onView={setLibraryView}
      papers={shownPapers}
      {...(folder.kind === "all" ? {} : { collectionName: folderName })}
      {...(folder.kind === "unfiled" ? { emptyText: "每篇論文都在資料夾裡了。" } : {})}
      loadError={sampleLibrary ? null : realLibrary.error}
      onPickPdf={pickPdf}
      onOpenPaper={(paper) => {
        if (!sampleLibrary) {
          go("reader");
          readerOpens.request({ paperId: paper.id });
        }
      }}
      {...(sampleLibrary
        ? {}
        : {
            claims,
            onOpenReview: openReview,
            onImport: (field: ImportField) => {
              askedImport.request({ field });
              go("import");
            },
            noted,
            reading: readingStatus,
            onShowReader: () => {
              go("reader");
            },
            onAttachPdf: async (paperId: string, file: File) =>
              window.kowhai.importer.attachPdf({ paperId, fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }),
            details: window.kowhai.library,
          })}
    />
  );
  const activeView = registeredViews.find((view) => view.id === screen);

  return (
    <div className="app" data-testid="app-root" data-screen={screen}>
      <header className="app-bar">
        <img src={icon} alt="" width={24} height={24} />
        {onReader && readerReading ? (
          <button
            type="button"
            className="app-bar-sync"
            data-testid="reading-back"
            onClick={() => {
              go(home);
            }}
          >
            {railLabel(rail, home)}
          </button>
        ) : null}
        <ReaderTabStrip
          tabs={reader.tabs}
          onReader={onReader}
          onSelect={reader.select}
          onClose={closePaper}
        />
        <input ref={fileInput} className="visually-hidden" data-testid="open-pdf" type="file" accept="application/pdf,.pdf" tabIndex={-1} aria-label="選擇 PDF" onChange={choosePdf} />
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
        <div ref={setToolSlot} className="reader-bar" hidden={!onReader} />
      </header>
      <ReaderMessages reader={reader} onPickPdf={pickPdf} />
      <SearchPalette
        onShowReader={() => {
          go("reader");
        }}
      />
      <PdfDrop enabled={onLibrary && !sampleLibrary} collections={collections} />
      <div className="app-body">
        <AppRail
          groups={rail}
          activeId={screen}
          states={railStates}
          hidden={onReader && readerReading}
          onPress={pressRail}
          onHelp={() => {
            setShortcutsShown(true);
          }}
        />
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
          {screen === "sync" ? <SyncScreen library={library} /> : null}
          {screen === "design" ? <DesignGallery /> : null}
          {activeView === undefined ? null : (
            <section className="screen" aria-label={activeView.label} data-testid={`view-${activeView.id}`}>
              {activeView.render({ navigate: go })}
            </section>
          )}
          <ReaderScreen reader={reader} hidden={!onReader} authorName="我" toolSlot={toolSlot} onReadingChange={onReadingChange} onTabShortcut={pressTabShortcut} />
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
      <Toaster />
      {shortcutsShown ? (
        <ShortcutSheet
          platform={window.kowhai.platform}
          onClose={() => {
            setShortcutsShown(false);
          }}
        />
      ) : null}
    </div>
  );
}
