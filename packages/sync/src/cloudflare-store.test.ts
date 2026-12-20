import { describe, expect, it } from "vitest";
import { CloudflareStore, packDeviceFile, unpackDeviceFile } from "./cloudflare-store";
import { RemoteStoreError } from "./remote-store";

interface Seen {
  readonly method: string;
  readonly url: string;
  readonly authorization: string | null;
  readonly body: Uint8Array | undefined;
}

function answering(status: number, body: string | Uint8Array, seen: Seen[] = []): typeof fetch {
  return (input, init) => {
    const headers = new Headers(init?.headers);
    const sent = init?.body;
    seen.push({
      method: init?.method ?? "GET",
      url: input instanceof Request ? input.url : input instanceof URL ? input.href : input,
      authorization: headers.get("Authorization"),
      body: sent instanceof Uint8Array ? sent : undefined,
    });
    return Promise.resolve(new Response(body, { status }));
  };
}

function store(send: typeof fetch): CloudflareStore {
  return new CloudflareStore({ baseUrl: "https://cloud.example", libraryId: "lab", token: "secret-token-1234", fetch: send });
}

async function failure(promise: Promise<unknown>): Promise<RemoteStoreError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof RemoteStoreError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected a RemoteStoreError");
}

describe("device file packing", () => {
  it("gives back the exact bytes it packed", () => {
    const content = new TextEncoder().encode("KWY1".concat("annotation ".repeat(5_000)));
    const packed = packDeviceFile(content);
    expect(packed.length).toBeLessThan(content.length / 10);
    expect(unpackDeviceFile(packed)).toEqual(content);
  });

  it("gives back an empty file and a file it did not pack unchanged", () => {
    expect(unpackDeviceFile(packDeviceFile(new Uint8Array()))).toEqual(new Uint8Array());
    const plain = new TextEncoder().encode("KWY1 plain");
    expect(unpackDeviceFile(plain)).toEqual(plain);
  });
});

describe("CloudflareStore", () => {
  it("sends the token and a packed device file under the library's address", async () => {
    const seen: Seen[] = [];
    const created = await store(answering(201, JSON.stringify({ id: "f1", name: "device-a.kowhai", version: "1" }), seen)).create(
      "device-a.kowhai",
      new TextEncoder().encode("KWY1 hello"),
    );
    expect(created).toEqual({ id: "f1", name: "device-a.kowhai", version: "1" });
    expect(seen[0]?.method).toBe("POST");
    expect(seen[0]?.url).toBe("https://cloud.example/v1/libraries/lab/devices?name=device-a.kowhai");
    expect(seen[0]?.authorization).toBe("Bearer secret-token-1234");
    const body = seen[0]?.body;
    expect(body === undefined ? undefined : unpackDeviceFile(body)).toEqual(new TextEncoder().encode("KWY1 hello"));
  });

  it("reads a missing device file as undefined", async () => {
    expect(await store(answering(404, "No such device file.")).get("0b1f0c4e-9a3c-4f0e-8a51-6e0f1d2c3b4a")).toBeUndefined();
  });

  it("calls a full cloud not worth retrying and a busy one worth retrying", async () => {
    const full = await failure(store(answering(507, "storageQuotaExceeded: storage space")).list());
    expect(full.status).toBe(507);
    expect(full.retryable).toBe(false);
    expect(full.message).toMatch(/storageQuotaExceeded/);
    expect((await failure(store(answering(503, "busy")).list())).retryable).toBe(true);
    expect((await failure(store(answering(429, "slow down")).list())).retryable).toBe(true);
    expect((await failure(store(answering(401, "wrong token")).list())).retryable).toBe(false);
  });

  it("calls an unreachable cloud worth retrying, with no status", async () => {
    const offline = await failure(store(() => Promise.reject(new TypeError("fetch failed"))).list());
    expect(offline.status).toBeUndefined();
    expect(offline.retryable).toBe(true);
  });

  it("refuses an answer that is not a file list", async () => {
    const odd = await failure(store(answering(200, JSON.stringify({ items: [] }))).list());
    expect(odd.retryable).toBe(false);
  });

  it("refuses a library id the cloud would not accept", () => {
    expect(() => new CloudflareStore({ baseUrl: "https://cloud.example", libraryId: "../other", token: "secret-token-1234" })).toThrow(RangeError);
  });
});
