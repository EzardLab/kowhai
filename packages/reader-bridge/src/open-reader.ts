import { parseAnnotationIds, parseReaderAnnotations, type ReaderAnnotation } from "./annotation";
import { zoteroReaderWindow } from "./boundaries/reader-window";

export const zoteroReaderPage = "./zotero-reader/reader.html";

export interface OpenReaderRequest {
  readonly pdf: Uint8Array;
  readonly authorName: string;
  readonly annotations: readonly ReaderAnnotation[];
  readonly onAnnotationsSaved: (annotations: readonly ReaderAnnotation[]) => void;
  readonly onAnnotationsDeleted: (ids: readonly string[]) => void;
  readonly onError: (error: unknown) => void;
}

const ignore = (): void => undefined;

const unusedCallbacks = [
  "onAddToNote",
  "onChangeSidebarView",
  "onChangeSidebarWidth",
  "onChangeViewState",
  "onDeletePages",
  "onOpenLink",
  "onOpenReadAloudFirstRunPopup",
  "onReadAloudEngineStateChanged",
  "onRotatePages",
  "onSaveCustomThemes",
  "onSetDarkTheme",
  "onSetDataTransferAnnotations",
  "onSetLightTheme",
  "onSetReadAloudVoice",
  "onSetZoom",
  "onTextSelectionAnnotationModeChange",
  "onToggleSidebar",
] as const;

function guard<T>(parse: (value: unknown) => T, deliver: (parsed: T) => void, onError: (error: unknown) => void) {
  return (value: unknown): void => {
    try {
      deliver(parse(value));
    } catch (error) {
      onError(error);
    }
  };
}

export function openReader(frame: HTMLIFrameElement, request: OpenReaderRequest): void {
  const target = zoteroReaderWindow(frame);
  target.createReader({
    ...Object.fromEntries(unusedCallbacks.map((name) => [name, ignore])),
    type: "pdf",
    data: { buf: request.pdf, url: frame.ownerDocument.location.href },
    annotations: request.annotations,
    readOnly: false,
    authorName: request.authorName,
    showAnnotations: true,
    sidebarOpen: true,
    sidebarWidth: 240,
    sidebarView: "annotations",
    onSaveAnnotations: guard(parseReaderAnnotations, request.onAnnotationsSaved, request.onError),
    onDeleteAnnotations: guard(parseAnnotationIds, request.onAnnotationsDeleted, request.onError),
    onConfirm: (title: string, text: string) => frame.ownerDocument.defaultView?.confirm(`${title}\n\n${text}`) ?? false,
  });
}
