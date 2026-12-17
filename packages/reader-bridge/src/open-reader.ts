import { parseAnnotationIds, parseReaderAnnotations, type ReaderAnnotation } from "./annotation";
import { readPageText } from "./boundaries/page-text";
import { zoteroReaderWindow } from "./boundaries/reader-window";
import { storedToReader, type AnnotationChange, type StoredAnnotation } from "./convert";
import { annotationsNeedingRelocation } from "./relocate";
import { createAnnotationSession, type AnnotationSession, type AnnotationStore, type UnsupportedAnnotation } from "./session";

export const zoteroReaderPage = "./zotero-reader/reader.html";

export interface OpenReaderRequest {
  readonly pdf: Uint8Array;
  readonly authorName: string;
  readonly annotations: readonly unknown[];
  readonly onAnnotationsSaved: (annotations: readonly ReaderAnnotation[]) => void;
  readonly onAnnotationsDeleted: (ids: readonly string[]) => void;
  readonly onError: (error: unknown) => void;
}

export interface ReaderHandle {
  readonly setAnnotations: (annotations: readonly unknown[]) => void;
  readonly unsetAnnotations: (ids: readonly string[]) => void;
  readonly pageText: (page: number) => Promise<string | undefined>;
  readonly show: (readerId: string) => void;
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

export function openReader(frame: HTMLIFrameElement, request: OpenReaderRequest): ReaderHandle {
  const target = zoteroReaderWindow(frame);
  const reader = target.createReader({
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
  const texts = new Map<number, Promise<string | undefined>>();
  return {
    setAnnotations: (annotations) => {
      reader.setAnnotations(annotations);
    },
    unsetAnnotations: (ids) => {
      reader.unsetAnnotations(ids);
    },
    pageText: (page) => {
      const known = texts.get(page);
      if (known !== undefined) {
        return known;
      }
      const reading = readPageText(frame, page).catch(() => undefined);
      texts.set(page, reading);
      return reading;
    },
    show: (readerId) => {
      reader.navigate({ annotationID: readerId });
      reader.setSelectedAnnotations([readerId]);
    },
  };
}

export interface OpenAnnotatedReaderRequest {
  readonly pdf: Uint8Array;
  readonly authorName: string;
  readonly authorNameOf: (authorId: string) => string;
  readonly stored: readonly StoredAnnotation[];
  readonly store: AnnotationStore;
  readonly onChange: (annotations: readonly StoredAnnotation[]) => void;
  readonly onNeedsRelocation: (ids: ReadonlySet<string>) => void;
  readonly onUnsupported: (annotations: readonly UnsupportedAnnotation[]) => void;
  readonly onError: (error: unknown) => void;
}

export interface AnnotatedReader {
  readonly session: AnnotationSession;
  readonly handle: ReaderHandle;
  readonly edit: (storedId: string, change: AnnotationChange) => Promise<StoredAnnotation | undefined>;
  readonly remove: (storedId: string) => Promise<void>;
  readonly show: (storedId: string) => boolean;
}

export function openAnnotatedReader(frame: HTMLIFrameElement, request: OpenAnnotatedReaderRequest): AnnotatedReader {
  return connectAnnotatedReader((readerRequest) => openReader(frame, readerRequest), request);
}

export function connectAnnotatedReader(open: (request: OpenReaderRequest) => ReaderHandle, request: OpenAnnotatedReaderRequest): AnnotatedReader {
  const pending: { session: AnnotationSession | undefined } = { session: undefined };
  const handle = open({
    pdf: request.pdf,
    authorName: request.authorName,
    annotations: request.stored.map((annotation) => storedToReader(annotation, request.authorNameOf(annotation.authorId))),
    onAnnotationsSaved: (annotations) => {
      void pending.session?.saved(annotations);
    },
    onAnnotationsDeleted: (ids) => {
      void pending.session?.deleted(ids);
    },
    onError: request.onError,
  });
  const session = createAnnotationSession({
    store: request.store,
    stored: request.stored,
    pageText: handle.pageText,
    onChange: request.onChange,
    onUnsupported: (annotations) => {
      handle.unsetAnnotations(annotations.map((annotation) => annotation.readerId));
      request.onUnsupported(annotations);
    },
    onError: request.onError,
  });
  pending.session = session;
  annotationsNeedingRelocation(request.stored, handle.pageText).then(request.onNeedsRelocation, request.onError);
  return {
    session,
    handle,
    edit: async (storedId, change) => {
      const readerId = session.readerIdFor(storedId);
      const updated = await session.edit(storedId, change);
      if (updated !== undefined && readerId !== undefined) {
        handle.setAnnotations([{ ...storedToReader(updated, request.authorNameOf(updated.authorId)), id: readerId }]);
      }
      return updated;
    },
    remove: async (storedId) => {
      const readerId = session.readerIdFor(storedId);
      await session.discard(storedId);
      if (readerId !== undefined) {
        handle.unsetAnnotations([readerId]);
      }
    },
    show: (storedId) => {
      const readerId = session.readerIdFor(storedId);
      if (readerId === undefined) {
        return false;
      }
      handle.show(readerId);
      return true;
    },
  };
}
