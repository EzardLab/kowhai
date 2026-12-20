import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import type { ParseResult } from "@kowhai/core";
import { parseCloudFile, parseCloudFileList, parseCloudPaper, parseCloudPaperList } from "./boundaries/cloudflare-responses";
import { isSha256, type RemotePaperFile, type RemotePaperFiles } from "./paper-files";
import { RemoteStoreError, type RemoteFile, type RemoteStore } from "./remote-store";

export interface CloudflareStoreOptions {
  readonly baseUrl: string;
  readonly libraryId: string;
  readonly token: string;
  readonly fetch?: typeof fetch;
}

const compressedMark = new TextEncoder().encode("KWB1");

export function packDeviceFile(content: Uint8Array): Uint8Array {
  const compressed = brotliCompressSync(content, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } });
  const packed = new Uint8Array(compressedMark.length + compressed.length);
  packed.set(compressedMark, 0);
  packed.set(compressed, compressedMark.length);
  return packed;
}

export function unpackDeviceFile(stored: Uint8Array): Uint8Array {
  const marked = compressedMark.every((byte, index) => stored[index] === byte);
  if (!marked) {
    return stored;
  }
  return new Uint8Array(brotliDecompressSync(stored.subarray(compressedMark.length)));
}

export class CloudflareStore implements RemoteStore, RemotePaperFiles {
  readonly #base: URL;
  readonly #token: string;
  readonly #fetch: typeof fetch;

  constructor(options: CloudflareStoreOptions) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(options.libraryId)) {
      throw new RangeError(`Not a library id the Kowhai cloud accepts: ${options.libraryId}`);
    }
    const root = options.baseUrl.endsWith("/") ? options.baseUrl : `${options.baseUrl}/`;
    this.#base = new URL(`v1/libraries/${options.libraryId}/`, root);
    this.#token = options.token;
    this.#fetch = options.fetch ?? fetch;
  }

  async list(): Promise<readonly RemoteFile[]> {
    const text = await (await this.#request("devices", { method: "GET" })).text();
    return checked(parseCloudFileList(text), "file list").files;
  }

  async get(id: string): Promise<RemoteFile | undefined> {
    const response = await this.#request(`devices/${encodeURIComponent(id)}`, { method: "GET" }, [404]);
    if (response.status === 404) {
      return undefined;
    }
    return checked(parseCloudFile(await response.text()), "file");
  }

  async read(id: string): Promise<Uint8Array> {
    const response = await this.#request(`devices/${encodeURIComponent(id)}/content`, { method: "GET" });
    return unpackDeviceFile(new Uint8Array(await response.arrayBuffer()));
  }

  async create(name: string, content: Uint8Array): Promise<RemoteFile> {
    const response = await this.#request(`devices?name=${encodeURIComponent(name)}`, { method: "POST", body: packDeviceFile(content) });
    return checked(parseCloudFile(await response.text()), "file");
  }

  async update(id: string, content: Uint8Array): Promise<RemoteFile> {
    const response = await this.#request(`devices/${encodeURIComponent(id)}/content`, { method: "PUT", body: packDeviceFile(content) });
    return checked(parseCloudFile(await response.text()), "file");
  }

  async listPaperFiles(): Promise<readonly RemotePaperFile[]> {
    const text = await (await this.#request("papers", { method: "GET" })).text();
    return checked(parseCloudPaperList(text), "paper list").papers;
  }

  async readPaperFile(id: string): Promise<Uint8Array> {
    const response = await this.#request(`papers/${encodeURIComponent(id)}/content`, { method: "GET" });
    return new Uint8Array(await response.arrayBuffer());
  }

  async createPaperFile(sha256: string, content: Uint8Array): Promise<RemotePaperFile> {
    if (!isSha256(sha256)) {
      throw new RangeError(`Not a sha256 in lower-case hex: ${sha256}`);
    }
    const response = await this.#request(`papers/${sha256}/content`, { method: "PUT", body: content });
    return checked(parseCloudPaper(await response.text()), "paper");
  }

  async #request(path: string, init: RequestInit, allowed: readonly number[] = []): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${this.#token}`);
    if (init.body !== undefined) {
      headers.set("Content-Type", "application/octet-stream");
    }
    let response: Response;
    try {
      response = await this.#fetch(new URL(path, this.#base), { ...init, headers });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new RemoteStoreError(`Could not reach the Kowhai cloud: ${message}`, { retryable: true });
    }
    if (response.ok || allowed.includes(response.status)) {
      return response;
    }
    const detail = (await response.text()).slice(0, 500);
    throw new RemoteStoreError(`The Kowhai cloud answered ${response.status}: ${detail}`, {
      status: response.status,
      retryable: response.status === 429 || (response.status >= 500 && response.status !== 507),
    });
  }
}

function checked<T>(result: ParseResult<T>, what: string): T {
  if (!result.ok) {
    throw new RemoteStoreError(`The Kowhai cloud sent an unexpected ${what}: ${result.error}`, { retryable: false });
  }
  return result.value;
}
