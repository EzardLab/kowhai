import { randomUUID } from "node:crypto";
import type { ParseResult } from "@kowhai/core";
import type { DriveAccount } from "./account-binding";
import {
  parseDriveAbout,
  parseDriveFile,
  parseDriveFileList,
  parseDriveFileMetadata,
  parseDriveFolder,
  parseDriveFolderList,
  parseDrivePaperFile,
  parseDrivePaperFileList,
  type DriveFile,
  type DrivePaperFile,
} from "./boundaries/drive-responses";
import { isSha256, paperFileName, type RemotePaperFile, type RemotePaperFiles } from "./paper-files";
import { RemoteStoreError, type RemoteFile, type RemoteStore } from "./remote-store";

export const driveFileScope = "https://www.googleapis.com/auth/drive.file";
export const defaultDriveApiBase = "https://www.googleapis.com";

const folderMimeType = "application/vnd.google-apps.folder";
const fileFields = "id,name,version";
const libraryProperty = "kowhaiLibrary";
const paperFileProperty = "kowhaiPaperFile";
const sha256Property = "kowhaiSha256";
const paperFileFields = "id,name,version,appProperties";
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
  }

  async list(): Promise<readonly RemoteFile[]> {
    const files: DriveFile[] = [];
    await this.#eachPage(libraryProperty, fileFields, (text) => {
      const page = checked(parseDriveFileList(text), "file list");
      files.push(...page.files);
      return page.nextPageToken;
    });
    return files;
  }

  async listPaperFiles(): Promise<readonly RemotePaperFile[]> {
    const files: DrivePaperFile[] = [];
    await this.#eachPage(paperFileProperty, paperFileFields, (text) => {
      const page = checked(parseDrivePaperFileList(text), "paper file list");
      files.push(...page.files);
      return page.nextPageToken;
    });
    return files.flatMap((file) => {
      const sha256 = file.appProperties?.[sha256Property];
      return sha256 !== undefined && isSha256(sha256) ? [{ id: file.id, sha256, version: file.version }] : [];
    });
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
      fields: paperFileFields,
      metadata,
      contentType: "application/pdf",
      content,
    });
    const file = checked(parseDrivePaperFile(text), "uploaded paper file");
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

  async #eachPage(property: string, fields: string, readPage: (text: string) => string | undefined): Promise<void> {
    let pageToken: string | undefined;
    do {
      const url = new URL(`${this.#apiBase}/drive/v3/files`);
      url.searchParams.set("q", `appProperties has { key = '${property}' and value = '${this.#libraryId}' } and trashed = false`);
      url.searchParams.set("fields", `nextPageToken,files(${fields})`);
      url.searchParams.set("pageSize", "1000");
      url.searchParams.set("spaces", "drive");
      if (pageToken !== undefined) {
        url.searchParams.set("pageToken", pageToken);
      }
      pageToken = readPage(await this.#text(url, { method: "GET" }));
    } while (pageToken !== undefined);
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
      return checked(parseDriveFile(text), "created file");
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
    return checked(parseDriveFile(text), "created file");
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
