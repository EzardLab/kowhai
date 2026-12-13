import { describe, expect, it } from "vitest";
import { googleOAuthClientFrom } from "./google-oauth-client";

describe("googleOAuthClientFrom", () => {
  it("accepts a Desktop client id and a secret", () => {
    expect(
      googleOAuthClientFrom({ clientId: " 1234-abc123.apps.googleusercontent.com ", clientSecret: "GOCSPX-x" }),
    ).toEqual({ clientId: "1234-abc123.apps.googleusercontent.com", clientSecret: "GOCSPX-x" });
  });

  it("returns nothing when a value is missing or not a client id", () => {
    expect(googleOAuthClientFrom({ clientId: undefined, clientSecret: "s" })).toBeUndefined();
    expect(googleOAuthClientFrom({ clientId: "", clientSecret: "s" })).toBeUndefined();
    expect(googleOAuthClientFrom({ clientId: "1234-abc.apps.googleusercontent.com", clientSecret: "" })).toBeUndefined();
    expect(googleOAuthClientFrom({ clientId: "not-a-client", clientSecret: "s" })).toBeUndefined();
  });
});
