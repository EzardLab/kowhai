export type SyncProblem = "offline" | "sign-in" | "drive-full" | "cloud-token" | "cloud-full" | "rate-limited" | "server" | "other";

export type SyncRemote = "drive" | "folder" | "cloud";

export interface FailureFacts {
  readonly status: number | undefined;
  readonly retryable: boolean;
  readonly message: string;
}

function cloudProblemOf(status: number | undefined, retryable: boolean): SyncProblem {
  if (status === undefined) {
    return retryable ? "offline" : "other";
  }
  if (status === 401) {
    return "cloud-token";
  }
  if (status === 507) {
    return "cloud-full";
  }
  if (status === 429) {
    return "rate-limited";
  }
  return status >= 500 ? "server" : "other";
}

export function syncProblemOf(failure: FailureFacts, remote: SyncRemote): SyncProblem {
  const { status, retryable, message } = failure;
  if (remote === "cloud") {
    return cloudProblemOf(status, retryable);
  }
  if (status === undefined) {
    if (remote === "drive" && /no longer accepts this sign-in/i.test(message)) {
      return "sign-in";
    }
    return remote === "drive" && retryable ? "offline" : "other";
  }
  if (status === 401) {
    return "sign-in";
  }
  if (status === 403 && /storageQuotaExceeded|quotaExceeded/i.test(message)) {
    return "drive-full";
  }
  if (status === 429 || (status === 403 && /rateLimit/i.test(message))) {
    return "rate-limited";
  }
  if (status >= 500) {
    return "server";
  }
  return "other";
}
