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

describe("syncProblemOf for the Kowhai cloud", () => {
  it("calls a full cloud full, whether storage or this month's writes ran out", () => {
    expect(syncProblemOf(facts(507, "The Kowhai cloud answered 507: storageQuotaExceeded: the Kowhai cloud has used up its storage space.", false), "cloud")).toBe("cloud-full");
    expect(syncProblemOf(facts(507, "The Kowhai cloud answered 507: storageQuotaExceeded: the Kowhai cloud has used up its writes for this month.", false), "cloud")).toBe("cloud-full");
  });

  it("calls a refused token a token problem, never a Google sign-in", () => {
    expect(syncProblemOf(facts(401, "The Kowhai cloud answered 401: Missing or wrong sync token.", false), "cloud")).toBe("cloud-token");
  });

  it("calls an unreachable cloud offline", () => {
    expect(syncProblemOf(facts(undefined, "Could not reach the Kowhai cloud: fetch failed"), "cloud")).toBe("offline");
    expect(syncProblemOf(facts(undefined, "The Kowhai cloud sent an unexpected file list", false), "cloud")).toBe("other");
  });

  it("names rate limits and server trouble and leaves the rest as other", () => {
    expect(syncProblemOf(facts(429, "The Kowhai cloud answered 429: slow down"), "cloud")).toBe("rate-limited");
    expect(syncProblemOf(facts(500, "The Kowhai cloud answered 500: The Kowhai cloud failed"), "cloud")).toBe("server");
    expect(syncProblemOf(facts(413, "The Kowhai cloud answered 413: The file is larger than the Kowhai cloud accepts.", false), "cloud")).toBe("other");
    expect(syncProblemOf(facts(403, "The Kowhai cloud answered 403: storageQuotaExceeded", false), "cloud")).toBe("other");
  });

  it("does not read a Drive-style full or sign-in message from the cloud as Google's", () => {
    expect(syncProblemOf(facts(undefined, "Google no longer accepts this sign-in. Sign in again.", false), "cloud")).toBe("other");
  });
});
