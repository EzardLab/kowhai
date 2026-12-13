import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { parseOAuthError, parseTokenResponse } from "./boundaries/oauth-responses";
import { driveFileScope } from "./google-drive-store";

export const googleAuthorizeUrl = "https://accounts.google.com/o/oauth2/v2/auth";
export const googleTokenUrl = "https://oauth2.googleapis.com/token";
export const googleRevokeUrl = "https://oauth2.googleapis.com/revoke";

export interface GoogleOAuthClient {
  readonly clientId: string;
  readonly clientSecret: string;
}

export interface GoogleTokens {
  readonly accessToken: string;
  readonly expiresAt: number;
  readonly refreshToken: string;
}

export type GoogleSignInErrorReason =
  | "denied"
  | "timed-out"
  | "cancelled"
  | "no-refresh-token"
  | "wrong-scope"
  | "token-exchange-failed"
  | "revoked";

export class GoogleSignInError extends Error {
  readonly reason: GoogleSignInErrorReason;

  constructor(reason: GoogleSignInErrorReason, message: string) {
    super(message);
    this.name = "GoogleSignInError";
    this.reason = reason;
  }
}

export interface SignInOptions {
  readonly client: GoogleOAuthClient;
  readonly openUrl: (url: string) => Promise<void>;
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: () => number;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

const finishedPage = `<!doctype html><meta charset="utf-8"><title>Kowhai</title><p>Kowhai has your answer. You can close this tab and go back to Kowhai.</p>`;

function base64Url(bytes: Buffer): string {
  return bytes.toString("base64url");
}

function grantedScopes(scope: string | undefined): readonly string[] {
  return scope === undefined ? [] : scope.split(" ").filter((each) => each !== "");
}

async function postForm(
  fetchFn: typeof globalThis.fetch,
  url: string,
  form: Record<string, string>,
): Promise<{ readonly status: number; readonly text: string }> {
  const response = await fetchFn(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
  });
  return { status: response.status, text: await response.text() };
}

function describeTokenError(status: number, text: string): string {
  const error = parseOAuthError(text);
  return error === undefined
    ? `Google's token endpoint answered ${String(status)}`
    : `Google's token endpoint answered ${String(status)}: ${error.error}`;
}

interface Callback {
  readonly code: string;
}

function waitForCallback(options: {
  readonly state: string;
  readonly timeoutMs: number;
  readonly signal: AbortSignal | undefined;
  readonly onListening: (redirectUri: string) => Promise<void>;
}): Promise<Callback> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    let settled = false;
    const finish = (outcome: () => void): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      server.close();
      server.closeAllConnections();
      outcome();
    };
    const timer = setTimeout(() => {
      finish(() => {
        reject(new GoogleSignInError("timed-out", "Google sign-in was not finished in time"));
      });
    }, options.timeoutMs);
    const onAbort = (): void => {
      finish(() => {
        reject(new GoogleSignInError("cancelled", "Google sign-in was cancelled"));
      });
    };
    options.signal?.addEventListener("abort", onAbort);
    server.on("request", (request: IncomingMessage, response: ServerResponse) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (request.method !== "GET" || url.pathname !== "/" || url.searchParams.get("state") !== options.state) {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Not found");
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(finishedPage);
      const code = url.searchParams.get("code");
      const error = url.searchParams.get("error");
      if (code !== null && code !== "") {
        finish(() => {
          resolve({ code });
        });
        return;
      }
      finish(() => {
        reject(new GoogleSignInError("denied", `Google sign-in did not finish: ${error ?? "no code"}`));
      });
    });
    server.on("error", (error) => {
      finish(() => {
        reject(error);
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const address: AddressInfo | string | null = server.address();
      if (address === null || typeof address === "string") {
        finish(() => {
          reject(new Error("The sign-in listener has no port"));
        });
        return;
      }
      options.onListening(`http://127.0.0.1:${String(address.port)}`).catch((error: unknown) => {
        finish(() => {
          reject(error instanceof Error ? error : new Error(String(error)));
        });
      });
    });
  });
}

export async function signInWithGoogle(options: SignInOptions): Promise<GoogleTokens> {
  const fetchFn = options.fetch ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  const verifier = base64Url(randomBytes(32));
  const challenge = base64Url(createHash("sha256").update(verifier).digest());
  const state = base64Url(randomBytes(16));
  let redirectUri = "";
  const { code } = await waitForCallback({
    state,
    timeoutMs: options.timeoutMs ?? 5 * 60_000,
    signal: options.signal,
    onListening: (uri) => {
      redirectUri = uri;
      const url = new URL(googleAuthorizeUrl);
      url.searchParams.set("client_id", options.client.clientId);
      url.searchParams.set("redirect_uri", uri);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("scope", driveFileScope);
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "S256");
      url.searchParams.set("state", state);
      url.searchParams.set("access_type", "offline");
      url.searchParams.set("prompt", "consent");
      return options.openUrl(url.toString());
    },
  });
  const startedAt = now();
  const { status, text } = await postForm(fetchFn, googleTokenUrl, {
    code,
    client_id: options.client.clientId,
    client_secret: options.client.clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: verifier,
  });
  const tokens = status === 200 ? parseTokenResponse(text) : undefined;
  if (tokens === undefined) {
    throw new GoogleSignInError("token-exchange-failed", describeTokenError(status, text));
  }
  const scopes = grantedScopes(tokens.scope);
  if (!scopes.includes(driveFileScope) || scopes.some((scope) => scope !== driveFileScope)) {
    await revokeGoogleToken(tokens.refresh_token ?? tokens.access_token, { fetch: fetchFn }).catch(() => undefined);
    throw new GoogleSignInError("wrong-scope", `Google granted ${scopes.join(" ") || "no scope"}, but Kowhai asks only for ${driveFileScope}`);
  }
  if (tokens.refresh_token === undefined) {
    throw new GoogleSignInError("no-refresh-token", "Google did not return a refresh token");
  }
  return {
    accessToken: tokens.access_token,
    expiresAt: startedAt + tokens.expires_in * 1000,
    refreshToken: tokens.refresh_token,
  };
}

export interface GoogleTokenSourceOptions {
  readonly client: GoogleOAuthClient;
  readonly refreshToken: string;
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: () => number;
}

const refreshMarginMs = 60_000;

export class GoogleTokenSource {
  readonly #client: GoogleOAuthClient;
  readonly #refreshToken: string;
  readonly #fetch: typeof globalThis.fetch;
  readonly #now: () => number;
  #accessToken: string | undefined;
  #expiresAt = 0;
  #refreshing: Promise<string> | undefined;

  constructor(options: GoogleTokenSourceOptions, initial?: { readonly accessToken: string; readonly expiresAt: number }) {
    this.#client = options.client;
    this.#refreshToken = options.refreshToken;
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#now = options.now ?? Date.now;
    if (initial !== undefined) {
      this.#accessToken = initial.accessToken;
      this.#expiresAt = initial.expiresAt;
    }
  }

  readonly getAccessToken = async (options: { readonly forceRefresh: boolean }): Promise<string> => {
    if (!options.forceRefresh && this.#accessToken !== undefined && this.#now() < this.#expiresAt - refreshMarginMs) {
      return this.#accessToken;
    }
    this.#refreshing ??= this.#refresh().finally(() => {
      this.#refreshing = undefined;
    });
    return this.#refreshing;
  };

  async #refresh(): Promise<string> {
    const startedAt = this.#now();
    const { status, text } = await postForm(this.#fetch, googleTokenUrl, {
      client_id: this.#client.clientId,
      client_secret: this.#client.clientSecret,
      refresh_token: this.#refreshToken,
      grant_type: "refresh_token",
    });
    const tokens = status === 200 ? parseTokenResponse(text) : undefined;
    if (tokens === undefined) {
      if (parseOAuthError(text)?.error === "invalid_grant") {
        throw new GoogleSignInError("revoked", "Google no longer accepts this sign-in. Sign in again.");
      }
      throw new GoogleSignInError("token-exchange-failed", describeTokenError(status, text));
    }
    this.#accessToken = tokens.access_token;
    this.#expiresAt = startedAt + tokens.expires_in * 1000;
    return tokens.access_token;
  }
}

export async function revokeGoogleToken(
  token: string,
  options: { readonly fetch?: typeof globalThis.fetch } = {},
): Promise<void> {
  const { status, text } = await postForm(options.fetch ?? globalThis.fetch, googleRevokeUrl, { token });
  if (status !== 200 && parseOAuthError(text)?.error !== "invalid_token") {
    throw new Error(`Google's revoke endpoint answered ${String(status)}`);
  }
}
