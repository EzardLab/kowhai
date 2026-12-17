export type SyncProblem = "offline" | "sign-in" | "drive-full" | "rate-limited" | "server" | "other";

export interface FailureFacts {
  readonly status: number | undefined;
  readonly retryable: boolean;
  readonly message: string;
}

export function syncProblemOf(failure: FailureFacts, remote: "drive" | "folder"): SyncProblem {
  const { status, retryable, message } = failure;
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
