import { DurableObject } from "cloudflare:workers";

export interface Env {
  readonly LIBRARY: DurableObjectNamespace<LibraryIndex>;
  readonly USAGE: DurableObjectNamespace<AccountUsage>;
  readonly FILES: R2Bucket;
  readonly SYNC_TOKEN?: string;
  readonly MAX_STORED_BYTES?: string;
  readonly MAX_WRITES_PER_MONTH?: string;
  readonly MAX_FILE_BYTES?: string;
}

type Kind = "device" | "paper";

export interface StoredFile {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly size: number;
}

export interface Limits {
  readonly storedBytes: number;
  readonly writesPerMonth: number;
  readonly fileBytes: number;
}

export type Reservation = { readonly ok: true } | { readonly ok: false; readonly reason: "storage" | "writes" };

export interface Usage {
  readonly storedBytes: number;
  readonly writesThisMonth: number;
  readonly limits: Limits;
}

const libraryIdPattern = /^[A-Za-z0-9_-]{1,64}$/;
const deviceIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sha256Pattern = /^[0-9a-f]{64}$/;
const fileNamePattern = /^[A-Za-z0-9._-]{1,200}$/;
const minimumTokenLength = 16;

export function limitsOf(env: Env): Limits {
  return {
    storedBytes: positive(env.MAX_STORED_BYTES, 9 * 1024 ** 3),
    writesPerMonth: positive(env.MAX_WRITES_PER_MONTH, 900_000),
    fileBytes: positive(env.MAX_FILE_BYTES, 95 * 1024 ** 2),
  };
}

function positive(text: string | undefined, fallback: number): number {
  if (text === undefined) {
    return fallback;
  }
  const value = Number(text);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function thisMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function numberField(row: Record<string, SqlStorageValue>, key: string): number {
  const value = row[key];
  if (typeof value !== "number") {
    throw new Error(`Column ${key} is not a number`);
  }
  return value;
}

function stringField(row: Record<string, SqlStorageValue>, key: string): string {
  const value = row[key];
  if (typeof value !== "string") {
    throw new Error(`Column ${key} is not text`);
  }
  return value;
}

function storedFile(row: Record<string, SqlStorageValue>): StoredFile {
  return {
    id: stringField(row, "id"),
    name: stringField(row, "name"),
    version: String(numberField(row, "version")),
    size: numberField(row, "size"),
  };
}

export class LibraryIndex extends DurableObject<Env> {
  readonly #sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#sql = ctx.storage.sql;
    this.#sql.exec(
      "CREATE TABLE IF NOT EXISTS files (kind TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, version INTEGER NOT NULL, PRIMARY KEY (kind, id))",
    );
  }

  list(kind: Kind): StoredFile[] {
    return this.#sql.exec("SELECT id, name, size, version FROM files WHERE kind = ? ORDER BY id", kind).toArray().map(storedFile);
  }

  find(kind: Kind, id: string): StoredFile | undefined {
    const row = this.#sql.exec("SELECT id, name, size, version FROM files WHERE kind = ? AND id = ?", kind, id).toArray()[0];
    return row === undefined ? undefined : storedFile(row);
  }

  record(kind: Kind, id: string, name: string, size: number): StoredFile {
    const next = this.#sql.exec("SELECT COALESCE(MAX(version), 0) + 1 AS next FROM files").one();
    const version = numberField(next, "next");
    this.#sql.exec(
      "INSERT INTO files (kind, id, name, size, version) VALUES (?, ?, ?, ?, ?) ON CONFLICT (kind, id) DO UPDATE SET size = excluded.size, version = excluded.version",
      kind,
      id,
      name,
      size,
      version,
    );
    return { id, name, size, version: String(version) };
  }
}

export class AccountUsage extends DurableObject<Env> {
  readonly #sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#sql = ctx.storage.sql;
    this.#sql.exec("CREATE TABLE IF NOT EXISTS counters (key TEXT PRIMARY KEY, value INTEGER NOT NULL)");
  }

  reserve(bytes: number, month: string): Reservation {
    const limits = limitsOf(this.env);
    const stored = this.#get("stored-bytes");
    const writes = this.#get(`writes:${month}`);
    if (writes + 1 > limits.writesPerMonth) {
      return { ok: false, reason: "writes" };
    }
    if (bytes > 0 && stored + bytes > limits.storedBytes) {
      return { ok: false, reason: "storage" };
    }
    this.#set("stored-bytes", Math.max(0, stored + bytes));
    this.#set(`writes:${month}`, writes + 1);
    return { ok: true };
  }

  release(bytes: number): void {
    this.#set("stored-bytes", Math.max(0, this.#get("stored-bytes") - bytes));
  }

  usage(month: string): Usage {
    return { storedBytes: this.#get("stored-bytes"), writesThisMonth: this.#get(`writes:${month}`), limits: limitsOf(this.env) };
  }

  #get(key: string): number {
    const row = this.#sql.exec("SELECT value FROM counters WHERE key = ?", key).toArray()[0];
    return row === undefined ? 0 : numberField(row, "value");
  }

  #set(key: string, value: number): void {
    this.#sql.exec("INSERT INTO counters (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, value);
  }
}

function text(status: number, message: string): Response {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

function listed(file: StoredFile): { readonly id: string; readonly name: string; readonly version: string } {
  return { id: file.id, name: file.name, version: file.version };
}

function authorized(request: Request, env: Env): boolean {
  const token = env.SYNC_TOKEN;
  if (token === undefined || token.length < minimumTokenLength) {
    return false;
  }
  const encoder = new TextEncoder();
  const given = encoder.encode(request.headers.get("Authorization") ?? "");
  const expected = encoder.encode(`Bearer ${token}`);
  return given.byteLength === expected.byteLength && crypto.subtle.timingSafeEqual(given, expected);
}

function usageCounter(env: Env): DurableObjectStub<AccountUsage> {
  return env.USAGE.get(env.USAGE.idFromName("account"));
}

function libraryIndex(env: Env, libraryId: string): DurableObjectStub<LibraryIndex> {
  return env.LIBRARY.get(env.LIBRARY.idFromName(libraryId));
}

function objectKey(libraryId: string, kind: Kind, id: string): string {
  return `libraries/${libraryId}/${kind === "device" ? "devices" : "papers"}/${id}`;
}

function contentLength(request: Request): number | undefined {
  const header = request.headers.get("Content-Length");
  if (header === null) {
    return undefined;
  }
  const value = Number(header);
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

type WriteOutcome = { readonly ok: true; readonly size: number } | { readonly ok: false; readonly response: Response };

async function writeObject(request: Request, env: Env, key: string, previousSize: number, sha256?: string): Promise<WriteOutcome> {
  const size = contentLength(request);
  if (size === undefined) {
    return { ok: false, response: text(411, "Send the file with a Content-Length header.") };
  }
  if (size > limitsOf(env).fileBytes) {
    return { ok: false, response: text(413, "The file is larger than the Kowhai cloud accepts.") };
  }
  const usage = usageCounter(env);
  const reservation = await usage.reserve(size - previousSize, thisMonth());
  if (!reservation.ok) {
    const what = reservation.reason === "storage" ? "storage space" : "writes for this month";
    return { ok: false, response: text(507, `storageQuotaExceeded: the Kowhai cloud has used up its ${what}.`) };
  }
  try {
    await env.FILES.put(key, request.body, sha256 === undefined ? undefined : { sha256 });
  } catch (error) {
    await usage.release(size - previousSize);
    const message = error instanceof Error ? error.message : String(error);
    return sha256 === undefined
      ? { ok: false, response: text(500, `Could not store the file: ${message}`) }
      : { ok: false, response: text(400, `The file does not match its sha256: ${message}`) };
  }
  return { ok: true, size };
}

async function readObject(env: Env, key: string): Promise<Response> {
  const object = await env.FILES.get(key);
  if (object === null) {
    return text(404, "The file is listed but its content is missing.");
  }
  return new Response(object.body, { headers: { "Content-Type": "application/octet-stream", "Content-Length": String(object.size) } });
}

async function devices(request: Request, env: Env, libraryId: string, rest: readonly string[]): Promise<Response> {
  const index = libraryIndex(env, libraryId);
  const [id, part, ...extra] = rest;
  if (id === undefined) {
    if (request.method === "GET") {
      return Response.json({ files: (await index.list("device")).map(listed) });
    }
    if (request.method === "POST") {
      const name = new URL(request.url).searchParams.get("name") ?? "";
      if (!fileNamePattern.test(name)) {
        return text(400, "A device file needs a plain file name.");
      }
      const newId = crypto.randomUUID();
      const written = await writeObject(request, env, objectKey(libraryId, "device", newId), 0);
      return written.ok ? Response.json(listed(await index.record("device", newId, name, written.size)), { status: 201 }) : written.response;
    }
    return text(405, "Use GET or POST.");
  }
  if (!deviceIdPattern.test(id) || extra.length > 0) {
    return text(404, "No such device file.");
  }
  const current = await index.find("device", id);
  if (current === undefined) {
    return text(404, "No such device file.");
  }
  if (part === undefined) {
    return request.method === "GET" ? Response.json(listed(current)) : text(405, "Use GET.");
  }
  if (part !== "content") {
    return text(404, "No such device file.");
  }
  if (request.method === "GET") {
    return readObject(env, objectKey(libraryId, "device", id));
  }
  if (request.method === "PUT") {
    const written = await writeObject(request, env, objectKey(libraryId, "device", id), current.size);
    return written.ok ? Response.json(listed(await index.record("device", id, current.name, written.size))) : written.response;
  }
  return text(405, "Use GET or PUT.");
}

async function papers(request: Request, env: Env, libraryId: string, rest: readonly string[]): Promise<Response> {
  const index = libraryIndex(env, libraryId);
  const [sha256, part, ...extra] = rest;
  if (sha256 === undefined) {
    if (request.method !== "GET") {
      return text(405, "Use GET.");
    }
    return Response.json({ papers: (await index.list("paper")).map((file) => ({ id: file.id, sha256: file.id, version: file.version })) });
  }
  if (!sha256Pattern.test(sha256) || part !== "content" || extra.length > 0) {
    return text(404, "No such paper file.");
  }
  const current = await index.find("paper", sha256);
  if (request.method === "GET") {
    return current === undefined ? text(404, "No such paper file.") : readObject(env, objectKey(libraryId, "paper", sha256));
  }
  if (request.method !== "PUT") {
    return text(405, "Use GET or PUT.");
  }
  if (current !== undefined) {
    return Response.json({ id: current.id, sha256: current.id, version: current.version });
  }
  const written = await writeObject(request, env, objectKey(libraryId, "paper", sha256), 0, sha256);
  if (!written.ok) {
    return written.response;
  }
  const stored = await index.record("paper", sha256, `${sha256}.pdf`, written.size);
  return Response.json({ id: stored.id, sha256: stored.id, version: stored.version }, { status: 201 });
}

async function route(request: Request, env: Env): Promise<Response> {
  const parts = new URL(request.url).pathname.split("/").filter((part) => part !== "");
  const [version, area, libraryId, collection, ...rest] = parts;
  if (version !== "v1") {
    return text(404, "Unknown address.");
  }
  if (area === "usage" && libraryId === undefined) {
    return request.method === "GET" ? Response.json(await usageCounter(env).usage(thisMonth())) : text(405, "Use GET.");
  }
  if (area !== "libraries" || libraryId === undefined || !libraryIdPattern.test(libraryId)) {
    return text(404, "Unknown address.");
  }
  if (collection === "devices") {
    return devices(request, env, libraryId, rest);
  }
  if (collection === "papers") {
    return papers(request, env, libraryId, rest);
  }
  return text(404, "Unknown address.");
}

export default {
  async fetch(request, env): Promise<Response> {
    if (!authorized(request, env)) {
      return text(401, "Missing or wrong sync token.");
    }
    try {
      return await route(request, env);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return text(500, `The Kowhai cloud failed: ${message}`);
    }
  },
} satisfies ExportedHandler<Env>;
