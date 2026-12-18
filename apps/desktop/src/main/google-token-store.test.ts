import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GoogleTokenStore, type SecretCipher } from "./google-token-store";

function cipher(available: boolean): SecretCipher {
  return {
    available: () => Promise.resolve(available),
    encrypt: (plain) => Promise.resolve(Buffer.from(`sealed:${Buffer.from(plain).toString("base64")}`)),
    decrypt: (sealed) => {
      const text = sealed.toString("utf8");
      if (!text.startsWith("sealed:")) {
        return Promise.reject(new Error("cannot open"));
      }
      return Promise.resolve({ value: Buffer.from(text.slice("sealed:".length), "base64").toString("utf8"), shouldReEncrypt: false });
    },
  };
}

describe("GoogleTokenStore", () => {
  it("keeps the refresh token only in sealed form", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-token-"));
    const store = new GoogleTokenStore(dir, cipher(true));
    expect(await store.save("refresh-secret")).toBe(true);
    expect((await readFile(join(dir, "google-sign-in.bin"), "utf8")).includes("refresh-secret")).toBe(false);
    expect(await new GoogleTokenStore(dir, cipher(true)).load()).toBe("refresh-secret");
    await store.clear();
    expect(await store.load()).toBeUndefined();
  });

  it("keeps nothing when the system cannot encrypt", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-token-"));
    const store = new GoogleTokenStore(dir, cipher(false));
    expect(await store.save("refresh-secret")).toBe(false);
    expect(await store.load()).toBeUndefined();
  });

  it("drops a file it cannot open", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-token-"));
    await writeFile(join(dir, "google-sign-in.bin"), "garbage");
    const store = new GoogleTokenStore(dir, cipher(true));
    expect(await store.load()).toBeUndefined();
    await expect(readFile(join(dir, "google-sign-in.bin"))).rejects.toThrow();
  });

  it("does not ask the system keyring at start when nothing was saved", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-token-"));
    let asked = 0;
    const counting: SecretCipher = {
      ...cipher(true),
      available: () => {
        asked += 1;
        return Promise.resolve(true);
      },
    };
    expect(await new GoogleTokenStore(dir, counting).load()).toBeUndefined();
    expect(asked).toBe(0);
  });

  it("keeps a saved file it cannot open yet because the system cannot decrypt now", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-token-"));
    expect(await new GoogleTokenStore(dir, cipher(true)).save("refresh-secret")).toBe(true);
    expect(await new GoogleTokenStore(dir, cipher(false)).load()).toBeUndefined();
    expect(await new GoogleTokenStore(dir, cipher(true)).load()).toBe("refresh-secret");
  });
});
