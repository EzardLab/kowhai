import { parseJson } from "@kowhai/core";
import { z } from "zod";

export interface FakeDriveRequest {
  readonly method: string;
  readonly path: string;
  readonly query: Readonly<Record<string, string>>;
}

interface StoredFile {
  readonly id: string;
  name: string;
  readonly mimeType: string;
  readonly targetId: string | undefined;
  parents: readonly string[];
  appProperties: Readonly<Record<string, string>>;
  content: Uint8Array;
  version: number;
  trashed: boolean;
  visibleAfterList: number;
}

export interface FakeDriveUser {
  readonly permissionId: string;
  readonly emailAddress?: string;
  readonly displayName?: string;
}

export interface FakeDriveOptions {
  readonly user?: FakeDriveUser;
  readonly pageSize?: number;
  readonly hideNewFilesForLists?: number;
}

const folderMimeType = "application/vnd.google-apps.folder";
const shortcutMimeType = "application/vnd.google-apps.shortcut";
const largestProperty = 124;
export const fakeDriveSimpleUploadLimit = 5 * 1024 * 1024;
const appPropertiesSchema = z
  .record(z.string(), z.string())
  .refine((properties) => Object.entries(properties).every(([key, value]) => new TextEncoder().encode(key + value).length <= largestProperty), {
    message: "An app property is limited to 124 bytes, key and value together",
  });
const metadataSchema = z.object({
  name: z.string(),
  mimeType: z.string().optional(),
  parents: z.array(z.string()).optional(),
  appProperties: appPropertiesSchema.optional(),
  shortcutDetails: z.object({ targetId: z.string() }).optional(),
});

const changeSchema = z.object({
  name: z.string().optional(),
  trashed: z.boolean().optional(),
  appProperties: appPropertiesSchema.optional(),
});

export class FakeDrive {
  readonly requests: FakeDriveRequest[] = [];
  readonly #files = new Map<string, StoredFile>();
  readonly #pageSize: number;
  readonly #user: FakeDriveUser;
  readonly #hideNewFilesForLists: number;
  #nextId = 1;
  #listCount = 0;
  #validToken = "token-1";
  #failures: { status: number; body: string; method: string | undefined }[] = [];
  #offline = false;
  #trashOnUpload: string | undefined;
  readonly #uploadSessions = new Map<string, { metadata: z.output<typeof metadataSchema>; length: number }>();
  readonly #updateSessions = new Map<string, { fileId: string; length: number }>();

  constructor(options: FakeDriveOptions = {}) {
    this.#pageSize = options.pageSize ?? 1000;
    this.#user = options.user ?? { permissionId: "fake-user", emailAddress: "someone@example.com", displayName: "Someone" };
    this.#hideNewFilesForLists = options.hideNewFilesForLists ?? 0;
  }

  get validToken(): string {
    return this.#validToken;
  }

  expireToken(): string {
    this.#validToken = `token-${this.#nextId++}`;
    return this.#validToken;
  }

  failNext(count: number, status = 503, body = "backendError"): void {
    for (let index = 0; index < count; index += 1) {
      this.#failures.push({ status, body, method: undefined });
    }
  }

  failNextRequestWithMethod(method: string, status = 503, body = "backendError"): void {
    this.#failures.push({ status, body, method });
  }

  clearFailures(): void {
    this.#failures = [];
  }

  setOffline(offline: boolean): void {
    this.#offline = offline;
  }

  fileNames(): string[] {
    return [...this.#files.values()].filter((file) => !file.trashed).map((file) => file.name).sort();
  }

  folderCount(name: string): number {
    return [...this.#files.values()].filter((file) => file.mimeType === folderMimeType && file.name === name).length;
  }

  contentOf(name: string): Uint8Array | undefined {
    return [...this.#files.values()].find((file) => file.name === name && !file.trashed)?.content;
  }

  paths(): string[] {
    return [...this.#files.values()]
      .filter((file) => !file.trashed && file.mimeType !== folderMimeType && file.mimeType !== shortcutMimeType)
      .map((file) => this.#pathOf(file))
      .sort();
  }

  shortcuts(): string[] {
    return [...this.#files.values()]
      .filter((file) => !file.trashed && file.mimeType === shortcutMimeType)
      .map((file) => {
        const target = this.#files.get(file.targetId ?? "");
        return `${this.#pathOf(file)} -> ${target === undefined || target.trashed ? "nothing" : this.#pathOf(target)}`;
      })
      .sort();
  }

  folderPaths(): string[] {
    return [...this.#files.values()]
      .filter((file) => !file.trashed && file.mimeType === folderMimeType)
      .map((file) => this.#pathOf(file))
      .sort();
  }

  personRenames(path: string, name: string): void {
    const file = this.#at(path);
    file.name = name;
    file.version += 1;
  }

  personMoves(path: string, folderPath: string): void {
    const file = this.#at(path);
    file.parents = [this.#at(folderPath).id];
    file.version += 1;
  }

  personMakesFolder(name: string): void {
    this.#store({ name, mimeType: folderMimeType, content: new Uint8Array() });
  }

  #at(path: string): StoredFile {
    const file = [...this.#files.values()].find((entry) => !entry.trashed && this.#pathOf(entry) === path);
    if (file === undefined) {
      throw new Error(`Nothing at ${path}`);
    }
    return file;
  }

  #pathOf(file: StoredFile): string {
    const parent = this.#files.get(file.parents[0] ?? "");
    return parent === undefined ? file.name : `${this.#pathOf(parent)}/${file.name}`;
  }

  trash(name: string): void {
    for (const file of [...this.#files.values()].filter((entry) => entry.name === name)) {
      this.#trash(file);
    }
  }

  #trash(file: StoredFile): void {
    file.trashed = true;
    for (const child of this.#files.values()) {
      if (!child.trashed && child.parents.includes(file.id)) {
        this.#trash(child);
      }
    }
  }

  trashOnNextUpload(name: string): void {
    this.#trashOnUpload = name;
  }

  paperFileCount(): number {
    return [...this.#files.values()].filter((file) => !file.trashed && file.appProperties["kowhaiPaperFile"] !== undefined).length;
  }

  replaceContent(name: string, content: Uint8Array): void {
    for (const file of this.#files.values()) {
      if (file.name === name) {
        file.content = content;
      }
    }
  }

  putRawFile(name: string, content: Uint8Array, appProperties: Readonly<Record<string, string>>): void {
    this.#store({ name, mimeType: "application/octet-stream", parents: [], appProperties, content });
  }

  readonly fetch: typeof fetch = (input, init) => Promise.resolve(this.#handle(input, init));

  #handle(input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1]): Response {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? "GET";
    const query = Object.fromEntries(url.searchParams.entries());
    this.requests.push({ method, path: url.pathname, query });
    if (this.#offline) {
      throw new TypeError("fetch failed");
    }
    const failureIndex = this.#failures.findIndex((entry) => entry.method === undefined || entry.method === method);
    const failure = this.#failures[failureIndex];
    if (failure !== undefined) {
      this.#failures.splice(failureIndex, 1);
      return new Response(failure.body, { status: failure.status });
    }
    const auth = new Headers(init?.headers).get("Authorization");
    if (auth !== `Bearer ${this.#validToken}`) {
      return new Response("Invalid Credentials", { status: 401 });
    }
    const body = toBytes(init?.body);
    const path = url.pathname;
    if (method === "GET" && path === "/drive/v3/about") {
      return json({ user: { kind: "drive#user", ...this.#user } });
    }
    if (method === "GET" && path === "/drive/v3/files") {
      return this.#list(query);
    }
    if (method === "POST" && path === "/drive/v3/files") {
      const metadata = parseJson(metadataSchema, new TextDecoder().decode(body));
      if (!metadata.ok) {
        return new Response(metadata.error, { status: 400 });
      }
      const targetId = metadata.value.shortcutDetails?.targetId;
      if ((metadata.value.mimeType === shortcutMimeType) !== (targetId !== undefined)) {
        return new Response("A shortcut needs a target, and only a shortcut has one", { status: 400 });
      }
      if (targetId !== undefined && [targetId, ...(metadata.value.parents ?? [])].some((id) => this.#files.get(id)?.trashed !== false)) {
        return new Response("File not found", { status: 404 });
      }
      const file = this.#store({ ...metadata.value, targetId, content: new Uint8Array() });
      return json({ id: file.id, name: file.name });
    }
    if (method === "POST" && path === "/upload/drive/v3/files" && query["uploadType"] === "multipart") {
      if (body.length > fakeDriveSimpleUploadLimit + 1024) {
        return new Response("Request Entity Too Large", { status: 413 });
      }
      const parts = splitMultipart(new Headers(init?.headers).get("Content-Type") ?? "", body);
      if (parts === undefined) {
        return new Response("Bad multipart body", { status: 400 });
      }
      const metadata = parseJson(metadataSchema, new TextDecoder().decode(parts.metadata));
      if (!metadata.ok) {
        return new Response(metadata.error, { status: 400 });
      }
      const trashedParent = (metadata.value.parents ?? []).some((parent) => this.#files.get(parent)?.trashed !== false);
      if (trashedParent) {
        return new Response("Parent folder not found", { status: 404 });
      }
      return json(describe(this.#store({ ...metadata.value, content: parts.content })));
    }
    if (method === "POST" && path === "/upload/drive/v3/files" && query["uploadType"] === "resumable") {
      const metadata = parseJson(metadataSchema, new TextDecoder().decode(body));
      if (!metadata.ok) {
        return new Response(metadata.error, { status: 400 });
      }
      const trashedParent = (metadata.value.parents ?? []).some((parent) => this.#files.get(parent)?.trashed !== false);
      if (trashedParent) {
        return new Response("Parent folder not found", { status: 404 });
      }
      const uploadId = `upload-${String(this.#nextId++).padStart(4, "0")}`;
      const length = Number(new Headers(init?.headers).get("X-Upload-Content-Length") ?? "-1");
      this.#uploadSessions.set(uploadId, { metadata: metadata.value, length });
      const location = new URL(url.href);
      location.searchParams.set("upload_id", uploadId);
      return new Response(null, { status: 200, headers: { Location: location.href } });
    }
    if (method === "PUT" && path === "/upload/drive/v3/files" && query["uploadType"] === "resumable") {
      const session = this.#uploadSessions.get(query["upload_id"] ?? "");
      if (session === undefined) {
        return new Response("Upload session not found", { status: 404 });
      }
      if (session.length >= 0 && session.length !== body.length) {
        return new Response("Upload length does not match", { status: 400 });
      }
      this.#uploadSessions.delete(query["upload_id"] ?? "");
      const file = this.#store({ ...session.metadata, content: body });
      return json(query["fields"]?.includes("appProperties") === true ? { ...describe(file), appProperties: file.appProperties } : describe(file));
    }
    const mediaMatch = /^\/upload\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (method === "PATCH" && mediaMatch?.[1] !== undefined && query["uploadType"] === "media") {
      if (body.length > fakeDriveSimpleUploadLimit) {
        return new Response("Request Entity Too Large", { status: 413 });
      }
      return this.#replaceContent(decodeURIComponent(mediaMatch[1]), body);
    }
    if (method === "PATCH" && mediaMatch?.[1] !== undefined && query["uploadType"] === "resumable") {
      const fileId = decodeURIComponent(mediaMatch[1]);
      const file = this.#files.get(fileId);
      if (file === undefined || file.trashed) {
        return new Response("File not found", { status: 404 });
      }
      const uploadId = `upload-${String(this.#nextId++).padStart(4, "0")}`;
      const length = Number(new Headers(init?.headers).get("X-Upload-Content-Length") ?? "-1");
      this.#updateSessions.set(uploadId, { fileId, length });
      const location = new URL(url.href);
      location.searchParams.set("upload_id", uploadId);
      return new Response(null, { status: 200, headers: { Location: location.href } });
    }
    if (method === "PUT" && mediaMatch?.[1] !== undefined && query["uploadType"] === "resumable") {
      const session = this.#updateSessions.get(query["upload_id"] ?? "");
      if (session === undefined || session.fileId !== decodeURIComponent(mediaMatch[1])) {
        return new Response("Upload session not found", { status: 404 });
      }
      if (session.length >= 0 && session.length !== body.length) {
        return new Response("Upload length does not match", { status: 400 });
      }
      this.#updateSessions.delete(query["upload_id"] ?? "");
      return this.#replaceContent(session.fileId, body);
    }
    const fileMatch = /^\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (method === "PATCH" && fileMatch?.[1] !== undefined) {
      return this.#change(decodeURIComponent(fileMatch[1]), query, body);
    }
    if (method === "GET" && fileMatch?.[1] !== undefined && query["alt"] === undefined) {
      const file = this.#files.get(decodeURIComponent(fileMatch[1]));
      if (file === undefined) {
        return new Response("File not found", { status: 404 });
      }
      return json({ ...describe(file), trashed: file.trashed });
    }
    if (method === "GET" && fileMatch?.[1] !== undefined && query["alt"] === "media") {
      const file = this.#files.get(decodeURIComponent(fileMatch[1]));
      if (file === undefined || file.trashed) {
        return new Response("File not found", { status: 404 });
      }
      return new Response(file.content.slice(), { status: 200 });
    }
    return new Response(`Fake Drive has no route for ${method} ${path}`, { status: 400 });
  }

  #change(id: string, query: Readonly<Record<string, string>>, body: Uint8Array): Response {
    const file = this.#files.get(id);
    const change = parseJson(changeSchema, new TextDecoder().decode(body));
    if (!change.ok) {
      return new Response(change.error, { status: 400 });
    }
    const added = query["addParents"];
    if (file === undefined || file.trashed || (added !== undefined && this.#files.get(added)?.trashed !== false)) {
      return new Response("File not found", { status: 404 });
    }
    const kept = file.parents.filter((parent) => parent !== query["removeParents"]);
    const parents = added === undefined ? kept : [...kept, added];
    if (parents.length > 1) {
      return new Response("A file cannot have more than one parent", { status: 403 });
    }
    file.parents = parents;
    file.name = change.value.name ?? file.name;
    file.appProperties = { ...file.appProperties, ...change.value.appProperties };
    file.version += 1;
    if (change.value.trashed === true) {
      this.#trash(file);
    }
    return json(describeFully(file));
  }

  #replaceContent(id: string, body: Uint8Array): Response {
    if (this.#trashOnUpload !== undefined) {
      this.trash(this.#trashOnUpload);
      this.#trashOnUpload = undefined;
    }
    const file = this.#files.get(id);
    if (file === undefined || file.trashed) {
      return new Response("File not found", { status: 404 });
    }
    file.content = body;
    file.version += 1;
    return json(describe(file));
  }

  #list(query: Readonly<Record<string, string>>): Response {
    this.#listCount += 1;
    const q = query["q"] ?? "";
    const visible = [...this.#files.values()].filter(
      (file) => !file.trashed && file.visibleAfterList < this.#listCount,
    );
    const folderName = /^name = '([^']*)' and mimeType = 'application\/vnd\.google-apps\.folder' and 'root' in parents and trashed = false$/.exec(q)?.[1];
    if (folderName !== undefined) {
      const folders = visible.filter((file) => file.mimeType === folderMimeType && file.name === folderName);
      return json({ files: folders.map((file) => ({ id: file.id, name: file.name })) });
    }
    const property = /^appProperties has \{ key = '([^']*)' and value = '([^']*)' \} and trashed = false$/.exec(q);
    if (property?.[1] === undefined || property[2] === undefined) {
      return new Response(`Fake Drive does not understand q=${q}`, { status: 400 });
    }
    const key = property[1];
    const value = property[2];
    const matching = visible.filter((file) => file.appProperties[key] === value);
    const start = Number(query["pageToken"] ?? "0");
    const pageSize = Math.min(Number(query["pageSize"] ?? "100"), this.#pageSize);
    const page = matching.slice(start, start + pageSize);
    const next = start + pageSize < matching.length ? String(start + pageSize) : undefined;
    const withProperties = query["fields"]?.includes("appProperties") === true;
    const files = page.map((file) => (withProperties ? describeFully(file) : describe(file)));
    return json(next === undefined ? { files } : { files, nextPageToken: next });
  }

  #store(input: {
    readonly name: string;
    readonly mimeType?: string | undefined;
    readonly targetId?: string | undefined;
    readonly parents?: readonly string[] | undefined;
    readonly appProperties?: Readonly<Record<string, string>> | undefined;
    readonly content: Uint8Array;
  }): StoredFile {
    const file: StoredFile = {
      id: `file-${String(this.#nextId++).padStart(4, "0")}`,
      name: input.name,
      mimeType: input.mimeType ?? "application/octet-stream",
      targetId: input.targetId,
      parents: input.parents ?? [],
      appProperties: input.appProperties ?? {},
      content: input.content,
      version: 1,
      trashed: false,
      visibleAfterList: this.#listCount + this.#hideNewFilesForLists,
    };
    this.#files.set(file.id, file);
    return file;
  }
}

function describe(file: StoredFile): { id: string; name: string; version: string } {
  return { id: file.id, name: file.name, version: String(file.version) };
}

function describeFully(file: StoredFile) {
  return { ...describe(file), parents: file.parents, appProperties: file.appProperties };
}

function json(value: unknown): Response {
  return new Response(JSON.stringify(value), { status: 200, headers: { "Content-Type": "application/json" } });
}

function toBytes(body: unknown): Uint8Array {
  if (body === undefined || body === null) {
    return new Uint8Array();
  }
  if (typeof body === "string") {
    return new TextEncoder().encode(body);
  }
  if (body instanceof Uint8Array) {
    return body.slice();
  }
  throw new TypeError("Fake Drive only reads string and Uint8Array bodies");
}

function splitMultipart(contentType: string, body: Uint8Array): { metadata: Uint8Array; content: Uint8Array } | undefined {
  const boundary = /boundary=([^;]+)/.exec(contentType)?.[1];
  if (boundary === undefined || !contentType.startsWith("multipart/related")) {
    return undefined;
  }
  const encoder = new TextEncoder();
  const delimiter = encoder.encode(`\r\n--${boundary}`);
  const headerEnd = encoder.encode("\r\n\r\n");
  const firstHeaderEnd = indexOf(body, headerEnd, 0);
  const firstEnd = indexOf(body, delimiter, firstHeaderEnd + 4);
  const secondHeaderEnd = indexOf(body, headerEnd, firstEnd + delimiter.length);
  const closing = encoder.encode(`\r\n--${boundary}--`);
  const secondEnd = lastIndexOf(body, closing);
  if (firstHeaderEnd < 0 || firstEnd < 0 || secondHeaderEnd < 0 || secondEnd < secondHeaderEnd + 4) {
    return undefined;
  }
  return {
    metadata: body.slice(firstHeaderEnd + 4, firstEnd),
    content: body.slice(secondHeaderEnd + 4, secondEnd),
  };
}

function indexOf(haystack: Uint8Array, needle: Uint8Array, from: number): number {
  for (let start = Math.max(from, 0); start + needle.length <= haystack.length; start += 1) {
    if (needle.every((value, offset) => haystack[start + offset] === value)) {
      return start;
    }
  }
  return -1;
}

function lastIndexOf(haystack: Uint8Array, needle: Uint8Array): number {
  for (let start = haystack.length - needle.length; start >= 0; start -= 1) {
    if (needle.every((value, offset) => haystack[start + offset] === value)) {
      return start;
    }
  }
  return -1;
}
