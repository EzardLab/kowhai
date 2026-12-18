export type ReaderLocation = { readonly annotationID: string } | { readonly pageIndex: number };

export interface ZoteroReaderOptions {
  readonly type: "pdf";
  readonly location?: ReaderLocation;
  readonly primaryViewState?: object;
  readonly data: { readonly buf: Uint8Array; readonly url: string };
  readonly annotations: readonly unknown[];
  readonly readOnly: boolean;
  readonly authorName: string;
  readonly showAnnotations: boolean;
  readonly sidebarOpen: boolean;
  readonly sidebarWidth: number;
  readonly sidebarView: "annotations" | "thumbnails" | "outline";
  readonly onSaveAnnotations: (annotations: unknown) => void;
  readonly onDeleteAnnotations: (ids: unknown) => void;
  readonly onConfirm: (title: string, text: string) => boolean;
  readonly [callback: `on${string}`]: unknown;
}

export interface ZoteroReader {
  readonly setAnnotations: (annotations: readonly unknown[]) => void;
  readonly unsetAnnotations: (ids: readonly string[]) => void;
  readonly navigate: (location: ReaderLocation) => unknown;
  readonly setSelectedAnnotations: (ids: readonly string[]) => void;
}

interface RawReaderWindow {
  readonly createReader: (options: ZoteroReaderOptions) => unknown;
}

export interface ZoteroReaderWindow {
  readonly createReader: (options: ZoteroReaderOptions) => ZoteroReader;
}

function hasCreateReader(value: object): value is RawReaderWindow {
  return typeof (value as { createReader?: unknown }).createReader === "function";
}

function isZoteroReader(value: unknown): value is ZoteroReader {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const reader = value as { setAnnotations?: unknown; unsetAnnotations?: unknown; navigate?: unknown; setSelectedAnnotations?: unknown };
  return (
    typeof reader.setAnnotations === "function" &&
    typeof reader.unsetAnnotations === "function" &&
    typeof reader.navigate === "function" &&
    typeof reader.setSelectedAnnotations === "function"
  );
}

export function zoteroReaderWindow(frame: HTMLIFrameElement): ZoteroReaderWindow {
  const target = frame.contentWindow;
  if (target === null || !hasCreateReader(target)) {
    throw new Error("The reader frame has not loaded zotero-reader/reader.html, or it loaded from another origin");
  }
  return {
    createReader: (options) => {
      const reader = target.createReader(options);
      if (!isZoteroReader(reader)) {
        throw new Error("zotero/reader's createReader did not return a reader with setAnnotations, unsetAnnotations, navigate and setSelectedAnnotations");
      }
      return reader;
    },
  };
}
