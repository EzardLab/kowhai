import { describe, expect, it } from "vitest";
import { checkAccountBinding, decodeAccountBinding, encodeAccountBinding } from "./account-binding";

const ada = { id: "perm-ada", email: "ada@example.com", name: "Ada" };
const bob = { id: "perm-bob", email: "bob@example.com", name: "Bob" };

describe("account binding", () => {
  it("binds a library to the first account that signs in", () => {
    expect(checkAccountBinding(undefined, ada)).toEqual({ kind: "bind", account: ada });
  });

  it("accepts the bound account again, even after its email or name changed", () => {
    const renamed = { ...ada, email: "ada@new.example.com", name: "Ada L." };
    expect(checkAccountBinding(ada, renamed)).toEqual({ kind: "same", account: renamed });
  });

  it("refuses a different account and names the bound one", () => {
    expect(checkAccountBinding(ada, bob)).toEqual({ kind: "other", bound: ada, account: bob });
  });

  it("writes and reads the binding file", () => {
    expect(decodeAccountBinding(encodeAccountBinding(ada))).toEqual(ada);
  });

  it("reads nothing from a damaged or foreign binding file", () => {
    expect(decodeAccountBinding("")).toBeUndefined();
    expect(decodeAccountBinding("{\"id\":\"\"}")).toBeUndefined();
    expect(decodeAccountBinding("{\"version\":2,\"id\":\"x\",\"email\":\"\",\"name\":\"\"}")).toBeUndefined();
  });
});
