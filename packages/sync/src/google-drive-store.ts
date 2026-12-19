import { randomUUID } from "node:crypto";
import type { ParseResult } from "@kowhai/core";
import type { DriveAccount } from "./account-binding";
import {
  parseDriveAbout,
  parseDriveFile,
  parseDriveFileMetadata,
  parseDriveFolder,
  parseDriveFolderList,
  parseDriveItem,
  parseDriveItemList,
  type DriveListedItem,
} from "./boundaries/drive-responses";
import { DriveCollections } from "./drive-collections";
import { arrangeLimit, DriveFolders, sha256Property, type ArrangeReport, type CollectionPlace, type DriveItem, type DriveItemChange, type PaperPlace } from "./drive-folders";
import { isSha256, paperFileName, type RemotePaperFile, type RemotePaperFiles } from "./paper-files";
import { RemoteStoreError, type RemoteFile, type RemoteStore } from "./remote-store";

export const driveFileScope = "https://www.googleapis.com/auth/drive.file";
export const defaultDriveApiBase = "https://www.googleapis.com";
export const driveFolderPage = "https://drive.google.com/drive/folders/";

const folderMimeType = "application/vnd.google-apps.folder";
const shortcutMimeType = "application/vnd.google-apps.shortcut";
const fileFields = "id,name,version";
const libraryProperty = "kowhaiLibrary";
const paperFileProperty = "kowhaiPaperFile";
const folderProperty = "kowhaiFolder";
const collectionItemProperty = "kowhaiCollectionItem";
const itemFields = "id,name,version,parents,appProperties";
const largestSimpleUpload = 4 * 1024 * 1024;

export type AccessTokenProvider = (options: { readonly forceRefresh: boolean }) => Promise<string>;

export interface GoogleDriveStoreOptions {
  readonly folderName: string;
  readonly libraryId: string;
  readonly getAccessToken: AccessTokenProvider;
  readonly fetch?: typeof fetch;
  readonly apiBase?: string;
}

export class GoogleDriveStore implements RemoteStore, RemotePaperFiles {
  readonly #folderName: string;
  readonly #libraryId: string;
  readonly #getAccessToken: AccessTokenProvider;
  readonly #fetch: typeof fetch;
  readonly #apiBase: string;
  readonly #folders: DriveFolders;
  readonly #collections: DriveCollections;
  #deviceFiles = new Map<string, DriveItem>();
  #paperFiles = new Map<string, DriveItem>();
  #folderId: Promise<string> | undefined;

  constructor(options: GoogleDriveStoreOptions) {
    if (options.folderName.trim() === "" || /['\\]/.test(options.folderName)) {
      throw new RangeError(`Folder name must not be empty or contain ' or \\: ${options.folderName}`);
    }
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(options.libraryId)) {
      throw new RangeError(`Library id must be 1 to 64 letters, digits, "_" or "-": ${options.libraryId}`);
    }
    this.#folderName = options.folderName;
    this.#libraryId = options.libraryId;
    this.#getAccessToken = options.getAccessToken;
    this.#fetch = options.fetch ?? fetch;
    this.#apiBase = options.apiBase ?? defaultDriveApiBase;
    this.#folders = new DriveFolders({
      rootFolder: () => this.#folder(),
      listFolders: () => this.#listItems(folderProperty, "folder list"),
      createFolder: (name, parent, appProperties) =>
        this.#createItem({ name, mimeType: folderMimeType, parents: [parent], appProperties: { ...appProperties, [folderProperty]: this.#libraryId } }),
      isThere: async (id) => (await this.get(id)) !== undefined,
      change: (item, change) => this.#change(item, change),
    });
    this.#collections = new DriveCollections({
      rootFolder: () => this.#folder(),
      listItems: () => this.#listItems(collectionItemProperty, "collection list"),
      createFolder: (name, parent, appProperties) =>
        this.#createItem({
          name,
          mimeType: folderMimeType,
          parents: [parent],
          appProperties: { ...appProperties, [collectionItemProperty]: this.#libraryId },
        }),
      createShortcut: (name, parent, targetId, appProperties) =>
        this.#createItem({
          name,
          mimeType: shortcutMimeType,
          parents: [parent],
          appProperties: { ...appProperties, [collectionItemProperty]: this.#libraryId },
          shortcutDetails: { targetId },
        }),
      isThere: async (id) => (await this.get(id)) !== undefined,
      change: (item, change) => this.#change(item, change),
      trashShortcut: (item) => this.#trash(item),
    });
  }

  async list(): Promise<readonly RemoteFile[]> {
    const files = await this.#listItems(libraryProperty, "file list");
    this.#deviceFiles = byId(files);
    return files.map(({ id, name, version }) => ({ id, name, version }));
  }

  async listPaperFiles(): Promise<readonly RemotePaperFile[]> {
    const files = await this.#listItems(paperFileProperty, "paper file list");
    this.#paperFiles = byId(files);
    return files.flatMap((file) => {
      const sha256 = file.appProperties[sha256Property];
      return sha256 !== undefined && isSha256(sha256) ? [{ id: file.id, sha256, version: file.version }] : [];
    });
  }

  async arrange(places: readonly PaperPlace[], collections?: readonly CollectionPlace[]): Promise<ArrangeReport> {
    const papers = await this.#folders.arrange([...this.#deviceFiles.values()], [...this.#paperFiles.values()], places);
    if (collections === undefined || papers.waiting > 0) {
      return papers;
    }
    const sorted = await this.#collections.arrange(collections, places, [...this.#paperFiles.values()], arrangeLimit - papers.changed);
    return { changed: papers.changed + sorted.changed, waiting: sorted.waiting, problem: papers.problem ?? sorted.problem };
  }

  async #createItem(
    metadata: Omit<DriveItem, "id"> & { readonly mimeType: string; readonly shortcutDetails?: { readonly targetId: string } },
  ): Promise<DriveItem> {
    const url = new URL(`${this.#apiBase}/drive/v3/files`);
    url.searchParams.set("fields", "id,name");
    const text = await this.#text(url, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify(metadata),
    });
    const { name, parents, appProperties } = metadata;
    return { id: checked(parseDriveFolder(text), "created item").id, name, parents, appProperties };
  }

  async #trash(item: DriveItem): Promise<void> {
    const url = new URL(`${this.#apiBase}/drive/v3/files/${encodeURIComponent(item.id)}`);
    url.searchParams.set("fields", "id");
    await this.#text(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ trashed: true }),
    });
  }

  async #change(item: DriveItem, change: DriveItemChange): Promise<DriveItem> {
    const url = new URL(`${this.#apiBase}/drive/v3/files/${encodeURIComponent(item.id)}`);
    url.searchParams.set("fields", itemFields);
    if (change.move !== undefined) {
      url.searchParams.set("addParents", change.move.to);
      url.searchParams.set("removeParents", change.move.from);
    }
    const text = await this.#text(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ name: change.name, appProperties: change.appProperties }),
    });
    const changed = checked(parseDriveItem(text), "changed file");
    for (const known of [this.#deviceFiles, this.#paperFiles]) {
      if (known.has(item.id)) {
        known.set(item.id, changed);
      }
    }
    return changed;
  }

  readPaperFile(id: string): Promise<Uint8Array> {
    return this.read(id);
  }

  async createPaperFile(sha256: string, content: Uint8Array): Promise<RemotePaperFile> {
    const name = paperFileName(sha256);
    const folderId = await this.#folder();
    const metadata = {
      name,
      mimeType: "application/pdf",
      parents: [folderId],
      appProperties: { [paperFileProperty]: this.#libraryId, [sha256Property]: sha256 },
    };
    const text = await this.#resumableUpload({
      method: "POST",
      path: "/upload/drive/v3/files",
      fields: fileFields,
      metadata,
      contentType: "application/pdf",
      content,
    });
    const file = checked(parseDriveFile(text), "uploaded paper file");
    this.#paperFiles.set(file.id, { ...metadata, id: file.id });
    return { id: file.id, sha256, version: file.version };
  }

  async #resumableUpload(upload: {
    readonly method: "POST" | "PATCH";
    readonly path: string;
    readonly fields: string;
    readonly metadata: unknown;
    readonly contentType: string;
    readonly content: Uint8Array;
  }): Promise<string> {
    const start = new URL(`${this.#apiBase}${upload.path}`);
    start.searchParams.set("uploadType", "resumable");
    start.searchParams.set("fields", upload.fields);
    const session = await this.#request(start, {
      method: upload.method,
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": upload.contentType,
        "X-Upload-Content-Length": String(upload.content.length),
      },
      body: JSON.stringify(upload.metadata),
    });
    const location = session.headers.get("Location");
    const uploadUrl = location === null ? undefined : urlOrUndefined(location);
    if (uploadUrl === undefined || uploadUrl.origin !== new URL(this.#apiBase).origin) {
      throw new RemoteStoreError("Google Drive did not give an upload address on its own site", { retryable: true });
    }
    return this.#text(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": upload.contentType },
      body: upload.content,
    });
  }

  async #listItems(property: string, what: string): Promise<DriveListedItem[]> {
    const items: DriveListedItem[] = [];
    let pageToken: string | undefined;
    do {
      const url = new URL(`${this.#apiBase}/drive/v3/files`);
      url.searchParams.set("q", `appProperties has { key = '${property}' and value = '${this.#libraryId}' } and trashed = false`);
      url.searchParams.set("fields", `nextPageToken,files(${itemFields})`);
      url.searchParams.set("pageSize", "1000");
      url.searchParams.set("spaces", "drive");
      if (pageToken !== undefined) {
        url.searchParams.set("pageToken", pageToken);
      }
      const page = checked(parseDriveItemList(await this.#text(url, { method: "GET" })), what);
      items.push(...page.files);
      pageToken = page.nextPageToken;
    } while (pageToken !== undefined);
    return items;
  }

  async get(id: string): Promise<RemoteFile | undefined> {
    const url = new URL(`${this.#apiBase}/drive/v3/files/${encodeURIComponent(id)}`);
    url.searchParams.set("fields", `${fileFields},trashed`);
    try {
      const found = checked(parseDriveFileMetadata(await this.#text(url, { method: "GET" })), "file");
      if (found.trashed === true) {
        this.#folderId = undefined;
        return undefined;
      }
      return { id: found.id, name: found.name, version: found.version };
    } catch (error) {
      if (error instanceof RemoteStoreError && error.status === 404) {
        this.#folderId = undefined;
        return undefined;
      }
      throw error;
    }
  }

  async account(): Promise<DriveAccount> {
    const url = new URL(`${this.#apiBase}/drive/v3/about`);
    url.searchParams.set("fields", "user(permissionId,emailAddress,displayName)");
    const { user } = checked(parseDriveAbout(await this.#text(url, { method: "GET" })), "account");
    return { id: user.permissionId, email: user.emailAddress ?? "", name: user.displayName ?? "" };
  }

  async read(id: string): Promise<Uint8Array> {
    const url = new URL(`${this.#apiBase}/drive/v3/files/${encodeURIComponent(id)}`);
    url.searchParams.set("alt", "media");
    const response = await this.#request(url, { method: "GET" });
    return new Uint8Array(await response.arrayBuffer());
  }

  async create(name: string, content: Uint8Array): Promise<RemoteFile> {
    const folderId = await this.#folder();
    const metadata = { name, parents: [folderId], appProperties: { [libraryProperty]: this.#libraryId } };
    if (content.length > largestSimpleUpload) {
      const text = await this.#resumableUpload({
        method: "POST",
        path: "/upload/drive/v3/files",
        fields: fileFields,
        metadata,
        contentType: "application/octet-stream",
        content,
      });
      return this.#created(text, metadata);
    }
    const url = new URL(`${this.#apiBase}/upload/drive/v3/files`);
    url.searchParams.set("uploadType", "multipart");
    url.searchParams.set("fields", fileFields);
    const boundary = `kowhai-${randomUUID()}`;
    const body = multipartBody(boundary, metadata, content);
    const text = await this.#text(url, {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body,
    });
    return this.#created(text, metadata);
  }

  #created(text: string, metadata: Omit<DriveItem, "id">): RemoteFile {
    const file = checked(parseDriveFile(text), "created file");
    this.#deviceFiles.set(file.id, { ...metadata, id: file.id });
    return file;
  }

  async update(id: string, content: Uint8Array): Promise<RemoteFile> {
    if (content.length > largestSimpleUpload) {
      const text = await this.#resumableUpload({
        method: "PATCH",
        path: `/upload/drive/v3/files/${encodeURIComponent(id)}`,
        fields: fileFields,
        metadata: {},
        contentType: "application/octet-stream",
        content,
      });
      return checked(parseDriveFile(text), "updated file");
    }
    const url = new URL(`${this.#apiBase}/upload/drive/v3/files/${encodeURIComponent(id)}`);
    url.searchParams.set("uploadType", "media");
    url.searchParams.set("fields", fileFields);
    const text = await this.#text(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/octet-stream" },
      body: content,
    });
    return checked(parseDriveFile(text), "updated file");
  }

  async folderPage(email: string): Promise<string> {
    const known = await this.#folder();
    const id = (await this.get(known)) === undefined ? await this.#folder() : known;
    const url = new URL(`${driveFolderPage}${encodeURIComponent(id)}`);
    if (email !== "") {
      url.searchParams.set("authuser", email);
    }
    return url.href;
  }

  #folder(): Promise<string> {
    if (this.#folderId === undefined) {
      const pending = this.#findOrCreateFolder();
      this.#folderId = pending;
      pending.catch(() => {
        if (this.#folderId === pending) {
          this.#folderId = undefined;
        }
      });
    }
    return this.#folderId;
  }

  async #findOrCreateFolder(): Promise<string> {
    const url = new URL(`${this.#apiBase}/drive/v3/files`);
    url.searchParams.set(
      "q",
      `name = '${this.#folderName}' and mimeType = '${folderMimeType}' and 'root' in parents and trashed = false`,
    );
    url.searchParams.set("fields", "files(id,name)");
    url.searchParams.set("spaces", "drive");
    const found = checked(parseDriveFolderList(await this.#text(url, { method: "GET" })), "folder list");
    const existing = [...found.files].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
    if (existing !== undefined) {
      return existing.id;
    }
    const createUrl = new URL(`${this.#apiBase}/drive/v3/files`);
    createUrl.searchParams.set("fields", "id,name");
    const created = await this.#text(createUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ name: this.#folderName, mimeType: folderMimeType }),
    });
    return checked(parseDriveFolder(created), "created folder").id;
  }

  async #text(url: URL, init: RequestInit): Promise<string> {
    const response = await this.#request(url, init);
    return response.text();
  }

  async #request(url: URL, init: RequestInit): Promise<Response> {
    let response = await this.#send(url, init, false);
    if (response.status === 401) {
      response = await this.#send(url, init, true);
    }
    if (response.ok) {
      return response;
    }
    const detail = (await response.text()).slice(0, 500);
    throw new RemoteStoreError(`Google Drive answered ${response.status}: ${detail}`, {
      status: response.status,
      retryable: response.status === 404 || response.status === 429 || response.status >= 500 || response.status === 403 && /rateLimit/i.test(detail),
    });
  }

  async #send(url: URL, init: RequestInit, forceRefresh: boolean): Promise<Response> {
    const token = await this.#getAccessToken({ forceRefresh });
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    try {
      return await this.#fetch(url, { ...init, headers });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new RemoteStoreError(`Could not reach Google Drive: ${message}`, { retryable: true });
    }
  }
}

function byId(files: readonly DriveItem[]): Map<string, DriveItem> {
  return new Map(files.map((file) => [file.id, file]));
}

function urlOrUndefined(text: string): URL | undefined {
  try {
    return new URL(text);
  } catch {
    return undefined;
  }
}

function checked<T>(result: ParseResult<T>, what: string): T {
  if (!result.ok) {
    throw new RemoteStoreError(`Google Drive sent an unexpected ${what}: ${result.error}`, { retryable: false });
  }
  return result.value;
}

function multipartBody(boundary: string, metadata: unknown, content: Uint8Array): Uint8Array {
  const encoder = new TextEncoder();
  const head = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`,
  );
  const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
  const body = new Uint8Array(head.length + content.length + tail.length);
  body.set(head, 0);
  body.set(content, head.length);
  body.set(tail, head.length + content.length);
  return body;
}
