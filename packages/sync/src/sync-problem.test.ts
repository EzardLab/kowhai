import { describe, expect, it } from "vitest";
import { syncProblemOf } from "./sync-problem";

const facts = (status: number | undefined, message: string, retryable = true) => ({ status, message, retryable });

describe("syncProblemOf", () => {
  it("calls a failure with no answer from Drive offline", () => {
    expect(syncProblemOf(facts(undefined, "Could not reach Google Drive: fetch failed"), "drive")).toBe("offline");
  });

  it("does not call a test folder problem offline", () => {
    expect(syncProblemOf(facts(undefined, "EACCES: permission denied"), "folder")).toBe("other");
  });

  it("names a refused sign-in", () => {
    expect(syncProblemOf(facts(401, "Google Drive answered 401: Invalid Credentials", false), "drive")).toBe("sign-in");
    expect(syncProblemOf(facts(undefined, "Google no longer accepts this sign-in. Sign in again.", false), "drive")).toBe("sign-in");
  });

  it("names a full Drive", () => {
    const body = 'Google Drive answered 403: {"error":{"errors":[{"reason":"storageQuotaExceeded"}]}}';
    expect(syncProblemOf(facts(403, body, false), "drive")).toBe("drive-full");
  });

  it("names rate limits", () => {
    expect(syncProblemOf(facts(429, "Google Drive answered 429: slow down"), "drive")).toBe("rate-limited");
    expect(syncProblemOf(facts(403, "Google Drive answered 403: userRateLimitExceeded"), "drive")).toBe("rate-limited");
  });

  it("names server trouble and leaves the rest as other", () => {
    expect(syncProblemOf(facts(503, "Google Drive answered 503: backendError"), "drive")).toBe("server");
    expect(syncProblemOf(facts(400, "Google Drive answered 400: bad request", false), "drive")).toBe("other");
  });
});
