import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AccountBindingFile, accountBindingFileName } from "./account-binding-file";

const ada = { id: "perm-ada", email: "ada@example.com", name: "Ada" };

describe("AccountBindingFile", () => {
  it("has no binding before the first sign-in", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-binding-"));
    expect(await new AccountBindingFile(dir).load()).toBeUndefined();
  });

  it("saves and loads the bound account", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-binding-"));
    await new AccountBindingFile(dir).save(ada);
    expect(await new AccountBindingFile(dir).load()).toEqual(ada);
    expect(await readFile(join(dir, accountBindingFileName), "utf8")).toContain("perm-ada");
  });

  it("stops on a damaged file instead of binding a new account over it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kowhai-binding-"));
    await writeFile(join(dir, accountBindingFileName), "not json");
    await expect(new AccountBindingFile(dir).load()).rejects.toThrow(/damaged/);
  });
});
