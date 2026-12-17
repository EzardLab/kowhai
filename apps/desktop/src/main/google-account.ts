import {
  GoogleDriveStore,
  GoogleSignInError,
  GoogleTokenSource,
  revokeGoogleToken,
  signInWithGoogle,
  type GoogleOAuthClient,
} from "@kowhai/sync";
import type { GoogleAccountStatus } from "../shared/bridge";
import type { GoogleTokenStore } from "./google-token-store";
import type { LibraryHost } from "./library-host";

export const driveFolderName = "Kowhai";
export const driveLibraryId = "default";

export interface GoogleAccountOptions {
  readonly client: GoogleOAuthClient | undefined;
  readonly tokens: GoogleTokenStore;
  readonly host: LibraryHost;
  readonly openUrl: (url: string) => Promise<void>;
  readonly fetch?: typeof globalThis.fetch;
  readonly unavailableMessage?: string;
}

export class GoogleAccount {
  readonly #options: GoogleAccountOptions;
  #status: GoogleAccountStatus;
  #refreshToken: string | undefined;
  #signIn: AbortController | undefined;

  constructor(options: GoogleAccountOptions) {
    this.#options = options;
    this.#status = options.client === undefined
      ? { state: "unavailable", message: options.unavailableMessage ?? "This build has no Google sign-in client." }
      : { state: "signed-out", message: "" };
  }

  get status(): GoogleAccountStatus {
    return this.#status;
  }

  async start(): Promise<GoogleAccountStatus> {
    const client = this.#options.client;
    if (client === undefined) {
      return this.#status;
    }
    const saved = await this.#options.tokens.load();
    if (saved !== undefined) {
      this.#connect(client, saved, undefined);
      this.#status = { state: "signed-in", message: "" };
    }
    return this.#status;
  }

  async signIn(): Promise<GoogleAccountStatus> {
    const client = this.#options.client;
    if (client === undefined || this.#status.state === "signing-in") {
      return this.#status;
    }
    const controller = new AbortController();
    this.#signIn = controller;
    this.#status = { state: "signing-in", message: "Finish signing in in your browser." };
    try {
      const tokens = await signInWithGoogle({
        client,
        openUrl: this.#options.openUrl,
        signal: controller.signal,
        ...(this.#options.fetch === undefined ? {} : { fetch: this.#options.fetch }),
      });
      if (this.#refreshToken !== undefined) {
        await this.#revoke(this.#refreshToken);
      }
      const kept = await this.#options.tokens.save(tokens.refreshToken);
      this.#connect(client, tokens.refreshToken, { accessToken: tokens.accessToken, expiresAt: tokens.expiresAt });
      this.#status = {
        state: "signed-in",
        message: kept ? "" : "This computer cannot store the sign-in safely, so you will sign in again next time Kowhai starts.",
      };
    } catch (error) {
      this.#status = { state: this.#refreshToken === undefined ? "signed-out" : "signed-in", message: describe(error) };
    } finally {
      this.#signIn = undefined;
    }
    return this.#status;
  }

  async signOut(): Promise<GoogleAccountStatus> {
    this.#signIn?.abort();
    const token = this.#refreshToken;
    this.#disconnect();
    await this.#options.tokens.clear();
    let message = "";
    if (token !== undefined && !(await this.#revoke(token))) {
      message = "Signed out here, but Google did not confirm. You can remove Kowhai under Third-party apps in your Google Account.";
    }
    this.#status = this.#options.client === undefined ? this.#status : { state: "signed-out", message };
    return this.#status;
  }

  #connect(client: GoogleOAuthClient, refreshToken: string, initial: { readonly accessToken: string; readonly expiresAt: number } | undefined): void {
    this.#refreshToken = refreshToken;
    const fetchOption = this.#options.fetch === undefined ? {} : { fetch: this.#options.fetch };
    const source = new GoogleTokenSource({ client, refreshToken, ...fetchOption }, initial);
    const store = new GoogleDriveStore({
      folderName: driveFolderName,
      libraryId: driveLibraryId,
      ...fetchOption,
      getAccessToken: async (options) => {
        try {
          return await source.getAccessToken(options);
        } catch (error) {
          if (error instanceof GoogleSignInError && error.reason === "revoked" && this.#refreshToken === refreshToken) {
            this.#disconnect();
            await this.#options.tokens.clear();
            this.#status = { state: "signed-out", message: error.message };
          }
          throw error;
        }
      },
    });
    this.#options.host.useStore("drive", store, store);
  }

  #disconnect(): void {
    this.#refreshToken = undefined;
    this.#options.host.useStore("off", undefined);
  }

  async #revoke(token: string): Promise<boolean> {
    try {
      await revokeGoogleToken(token, this.#options.fetch === undefined ? {} : { fetch: this.#options.fetch });
      return true;
    } catch {
      return false;
    }
  }
}

function describe(error: unknown): string {
  if (error instanceof GoogleSignInError) {
    switch (error.reason) {
      case "denied":
        return "Google sign-in was not allowed.";
      case "timed-out":
        return "Google sign-in took too long. Try again.";
      case "cancelled":
        return "Google sign-in was cancelled.";
      case "wrong-scope":
        return "Google gave a different permission than Kowhai asks for, so Kowhai did not keep it.";
      default:
        return error.message;
    }
  }
  return error instanceof Error ? error.message : String(error);
}
