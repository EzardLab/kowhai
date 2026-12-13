export interface ZoteroReaderOptions {
  readonly type: "pdf";
  readonly data: { readonly buf: Uint8Array; readonly url: string };
  readonly annotations: readonly unknown[];
  readonly readOnly: boolean;
  readonly authorName: string;
  readonly showAnnotations: boolean;
  readonly sidebarOpen: boolean;
  readonly sidebarWidth: number;
  readonly sidebarView: "annotations";
  readonly onSaveAnnotations: (annotations: unknown) => void;
  readonly onDeleteAnnotations: (ids: unknown) => void;
  readonly onConfirm: (title: string, text: string) => boolean;
  readonly [callback: `on${string}`]: unknown;
}

export interface ZoteroReaderWindow {
  readonly createReader: (options: ZoteroReaderOptions) => unknown;
}

function hasCreateReader(value: object): value is ZoteroReaderWindow {
  return typeof (value as { createReader?: unknown }).createReader === "function";
}

export function zoteroReaderWindow(frame: HTMLIFrameElement): ZoteroReaderWindow {
  const target = frame.contentWindow;
  if (target === null || !hasCreateReader(target)) {
    throw new Error("The reader frame has not loaded zotero-reader/reader.html, or it loaded from another origin");
  }
  return target;
}
