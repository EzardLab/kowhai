import { selectionFromRanges, withAskItem, type ReaderSelection } from "../selection";
import { scrollModeFrom, spreadModeFrom, viewMenu, type ContextMenuGroups, type ReaderViewControls, type ReaderViewState, type SplitType } from "../view-menu";

type Fn = (...args: readonly unknown[]) => unknown;

function method(target: object, name: string): Fn | undefined {
  const value: unknown = Reflect.get(target, name);
  return typeof value === "function" ? (value as Fn).bind(target) : undefined;
}

function invoke(target: object, name: string, ...args: readonly unknown[]): unknown {
  const call = method(target, name);
  if (call === undefined) {
    throw new Error(`zotero/reader has no ${name}()`);
  }
  return call(...args);
}

const flag = (target: object, name: string): boolean => Reflect.get(target, name) === true;

function splitFrom(value: unknown): SplitType {
  return value === "horizontal" || value === "vertical" ? value : undefined;
}

function readState(reader: object): ReaderViewState | undefined {
  if (Reflect.get(reader, "_lastView") === undefined) {
    return undefined;
  }
  const spread = spreadModeFrom(Reflect.get(reader, "spreadMode"));
  const scroll = scrollModeFrom(Reflect.get(reader, "scrollMode"));
  if (spread === undefined || scroll === undefined) {
    return undefined;
  }
  const state: unknown = Reflect.get(reader, "_state");
  return {
    spread,
    scroll,
    canCopy: flag(reader, "canCopy"),
    canZoomIn: flag(reader, "canZoomIn"),
    canZoomOut: flag(reader, "canZoomOut"),
    zoomAuto: flag(reader, "zoomAutoEnabled"),
    zoomPageWidth: flag(reader, "zoomPageWidthEnabled"),
    zoomPageHeight: flag(reader, "zoomPageHeightEnabled"),
    split: typeof state === "object" && state !== null ? splitFrom(Reflect.get(state, "splitType")) : undefined,
  };
}

export function readerViewControls(reader: object): ReaderViewControls {
  return {
    state: () => readState(reader),
    copy: () => invoke(reader, "copy"),
    zoomIn: () => invoke(reader, "zoomIn"),
    zoomOut: () => invoke(reader, "zoomOut"),
    zoomAuto: () => invoke(reader, "zoomAuto"),
    zoomPageWidth: () => invoke(reader, "zoomPageWidth"),
    zoomPageHeight: () => invoke(reader, "zoomPageHeight"),
    setSpreadMode: (mode) => {
      Reflect.set(reader, "spreadMode", mode);
    },
    setScrollMode: (mode) => {
      Reflect.set(reader, "scrollMode", mode);
    },
    toggleHorizontalSplit: () => invoke(reader, "toggleHorizontalSplit"),
    toggleVerticalSplit: () => invoke(reader, "toggleVerticalSplit"),
    openViewOptions: () => invoke(reader, "toggleAppearancePopup", true),
  };
}

function child(target: unknown, name: string): object | undefined {
  if (typeof target !== "object" || target === null) {
    return undefined;
  }
  const value: unknown = Reflect.get(target, name);
  return typeof value === "object" && value !== null ? value : undefined;
}

export function settleViewerLocation(reader: object): void {
  for (const name of ["_primaryView", "_secondaryView"]) {
    const viewer = child(child(child(child(reader, name), "_iframeWindow"), "PDFViewerApplication"), "pdfViewer");
    if (viewer !== undefined) {
      method(viewer, "update")?.();
    }
  }
}

export async function whenInitialized(reader: object): Promise<void> {
  const view: unknown = Reflect.get(reader, "_primaryView");
  if (typeof view === "object" && view !== null) {
    await (Reflect.get(view, "initializedPromise") as unknown);
  }
}

interface PageView {
  readonly view: object;
  readonly options: object;
}

function pageViewFor(reader: object, inner: HTMLIFrameElement): PageView | undefined {
  for (const name of ["_primaryView", "_secondaryView"]) {
    const view: unknown = Reflect.get(reader, name);
    if (typeof view === "object" && view !== null && Reflect.get(view, "_iframe") === inner) {
      const options: unknown = Reflect.get(view, "_options");
      return typeof options === "object" && options !== null ? { view, options } : undefined;
    }
  }
  return undefined;
}

function annotationIds(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item: unknown) => {
    const id: unknown = typeof item === "object" && item !== null ? Reflect.get(item, "id") : undefined;
    return typeof id === "string" ? [id] : [];
  });
}

function openMenuFor(reader: object, inner: HTMLIFrameElement, event: MouseEvent, menu: (view: object) => ContextMenuGroups): void {
  const page = pageViewFor(reader, inner);
  if (page === undefined || method(page.view, "_textAnnotationFocused")?.() === true) {
    return;
  }
  event.preventDefault();
  const box = inner.getBoundingClientRect();
  const x = box.x + event.clientX;
  const y = box.y + event.clientY;
  const position = method(page.view, "pointerEventToPosition")?.(event);
  const hit = position === undefined || position === null ? [] : annotationIds(method(page.view, "getSelectableAnnotations")?.(position));
  const selected = annotationIds(method(page.view, "getSelectedAnnotations")?.());
  const target = hit[0];
  if (target !== undefined && !flag(reader, "canCopy")) {
    const ids = selected.includes(target) ? selected : [target];
    if (!selected.includes(target)) {
      invoke(page.options, "onSelectAnnotations", [target], event);
    }
    invoke(page.options, "onOpenAnnotationContextMenu", { ids, x, y, view: true });
    return;
  }
  if (selected.length > 0) {
    invoke(page.options, "onSelectAnnotations", [], event);
  }
  invoke(reader, "openContextMenu", { x, y, itemGroups: menu(page.view) });
}

const elementNode = 1;

function framesIn(node: Node): readonly HTMLIFrameElement[] {
  if (node.nodeType !== elementNode) {
    return [];
  }
  const element = node as Element;
  const nested = [...element.querySelectorAll("iframe")];
  return element.nodeName === "IFRAME" ? [element as HTMLIFrameElement, ...nested] : nested;
}

export function eachInnerDocument(frame: HTMLIFrameElement, attach: (inner: HTMLIFrameElement, doc: Document) => void): void {
  const doc = frame.contentDocument;
  if (doc === null) {
    return;
  }
  const hooked = new WeakSet<Document>();
  const listen = (inner: HTMLIFrameElement) => {
    const hook = () => {
      const innerDoc = inner.contentDocument;
      if (innerDoc === null || hooked.has(innerDoc)) {
        return;
      }
      hooked.add(innerDoc);
      attach(inner, innerDoc);
    };
    hook();
    inner.addEventListener("load", hook);
  };
  doc.querySelectorAll("iframe").forEach(listen);
  new MutationObserver((records) => {
    for (const record of records) {
      record.addedNodes.forEach((node) => {
        framesIn(node).forEach(listen);
      });
    }
  }).observe(doc.documentElement, { childList: true, subtree: true });
}

function selectionIn(view: object): ReaderSelection | undefined {
  return selectionFromRanges(Reflect.get(view, "_selectionRanges"));
}

export function watchViewContextMenus(
  frame: HTMLIFrameElement,
  reader: object,
  onError: (error: unknown) => void,
  onAskAboutSelection?: (selection: ReaderSelection) => void,
): void {
  const controls = readerViewControls(reader);
  eachInnerDocument(frame, (inner, innerDoc) => {
    innerDoc.addEventListener(
      "contextmenu",
      (event) => {
        try {
          openMenuFor(reader, inner, event, (view) => withAskItem(viewMenu(controls), selectionIn(view), onAskAboutSelection));
        } catch (error) {
          onError(error);
        }
      },
      true,
    );
  });
}

export function watchReaderKeys(frame: HTMLIFrameElement, onKeyDown: (event: KeyboardEvent) => void): void {
  frame.contentDocument?.addEventListener("keydown", onKeyDown, true);
  eachInnerDocument(frame, (_inner, innerDoc) => {
    innerDoc.addEventListener("keydown", onKeyDown, true);
  });
}

export function setSidebarOpen(reader: object, open: boolean): void {
  invoke(reader, "toggleSidebar", open);
}
