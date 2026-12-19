import {
  checkAccountBinding,
  GoogleDriveStore,
  GoogleSignInError,
  GoogleTokenSource,
  revokeGoogleToken,
  signInWithGoogle,
  type GoogleOAuthClient,
} from "@kowhai/sync";
import type { GoogleAccountStatus } from "../shared/bridge";
import type { AccountBindingFile } from "./account-binding-file";
import type { GoogleTokenStore } from "./google-token-store";
import type { LibraryHost } from "./library-host";

export const driveFolderName = "Kowhai";
export const driveLibraryId = "default";

type AccountCheck = { readonly kind: "ok" } | { readonly kind: "unreadable" | "other"; readonly message: string };
type InitialToken = { readonly accessToken: string; readonly expiresAt: number };

export interface GoogleAccountOptions {
  readonly client: GoogleOAuthClient | undefined;
  readonly tokens: GoogleTokenStore;
  readonly binding: AccountBindingFile;
  readonly host: LibraryHost;
  readonly openUrl: (url: string) => Promise<void>;
  readonly fetch?: typeof globalThis.fetch;
  readonly unavailableMessage?: string;
}

export class GoogleAccount {
  readonly #options: GoogleAccountOptions;
  #status: GoogleAccountStatus;
  #refreshToken: string | undefined;
  #store: GoogleDriveStore | undefined;
  #signIn: AbortController | undefined;
  #email = "";
  #ready: Promise<void> = Promise.resolve();

  constructor(options: GoogleAccountOptions) {
    this.#options = options;
    this.#status = options.client === undefined
      ? { state: "unavailable", message: options.unavailableMessage ?? "This build has no Google sign-in client.", email: "" }
      : { state: "signed-out", message: "", email: "" };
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
      const store = this.#connect(client, saved, undefined);
      this.#status = { state: "signed-in", message: "", email: "" };
      this.#ready = this.#learnAccount(store, saved);
    }
    return this.#status;
  }

  ready(): Promise<void> {
    return this.#ready;
  }

  async signIn(): Promise<GoogleAccountStatus> {
    const client = this.#options.client;
    if (client === undefined || this.#status.state === "signing-in") {
      return this.#status;
    }
    const controller = new AbortController();
    this.#signIn = controller;
    this.#status = { state: "signing-in", message: "Finish signing in in your browser.", email: this.#email };
    try {
      const tokens = await signInWithGoogle({
        client,
        openUrl: this.#options.openUrl,
        signal: controller.signal,
        ...(this.#options.fetch === undefined ? {} : { fetch: this.#options.fetch }),
      });
      const initial = { accessToken: tokens.accessToken, expiresAt: tokens.expiresAt };
      const check = await this.#checkAccount(this.#storeFor(client, tokens.refreshToken, initial));
      if (check.kind !== "ok") {
        await this.#revoke(tokens.refreshToken);
        this.#status = { ...this.#currentState(), message: check.message };
        return this.#status;
      }
      if (this.#refreshToken !== undefined) {
        await this.#revoke(this.#refreshToken);
      }
      const kept = await this.#options.tokens.save(tokens.refreshToken);
      this.#connect(client, tokens.refreshToken, initial);
      this.#status = {
        state: "signed-in",
        message: kept ? "" : "This computer cannot store the sign-in safely, so you will sign in again next time Kowhai starts.",
        email: this.#email,
      };
    } catch (error) {
      this.#status = { ...this.#currentState(), message: describe(error) };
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
    this.#email = "";
    this.#status = this.#options.client === undefined ? this.#status : { state: "signed-out", message, email: "" };
    return this.#status;
  }

  async openDrive(): Promise<GoogleAccountStatus> {
    const store = this.#store;
    if (store === undefined) {
      return this.#status;
    }
    try {
      await this.#options.openUrl(await store.folderPage(this.#email));
      return this.#status;
    } catch (error) {
      return { ...this.#status, message: `Kowhai could not open its Google Drive folder. ${describe(error)}` };
    }
  }

  #currentState(): Omit<GoogleAccountStatus, "message"> {
    return this.#refreshToken === undefined ? { state: "signed-out", email: "" } : { state: "signed-in", email: this.#email };
  }

  async #checkAccount(store: GoogleDriveStore): Promise<AccountCheck> {
    let account;
    try {
      account = await store.account();
    } catch (error) {
      return { kind: "unreadable", message: `Kowhai could not read which Google account this is, so it did not keep the sign-in. ${describe(error)}` };
    }
    const check = checkAccountBinding(await this.#options.binding.load(), account);
    if (check.kind === "other") {
      return { kind: "other", message: `This library is tied to ${check.bound.email || "another Google account"}. Sign in with that account to sync it.` };
    }
    if (check.kind === "bind") {
      await this.#options.binding.save(account);
    }
    this.#email = account.email;
    return { kind: "ok" };
  }

  async #learnAccount(store: GoogleDriveStore, refreshToken: string): Promise<void> {
    try {
      const check = await this.#checkAccount(store);
      if (this.#refreshToken !== refreshToken) {
        return;
      }
      if (check.kind === "other") {
        this.#disconnect();
        await this.#options.tokens.clear();
        await this.#revoke(refreshToken);
        this.#status = { state: "signed-out", message: check.message, email: "" };
        return;
      }
      if (this.#status.state === "signed-in") {
        this.#status = { ...this.#status, email: this.#email };
      }
    } catch {
      return;
    }
  }

  #connect(client: GoogleOAuthClient, refreshToken: string, initial: InitialToken | undefined): GoogleDriveStore {
    this.#refreshToken = refreshToken;
    const store = this.#storeFor(client, refreshToken, initial);
    this.#store = store;
    this.#options.host.useStore("drive", store, store);
    return store;
  }

  #storeFor(client: GoogleOAuthClient, refreshToken: string, initial: InitialToken | undefined): GoogleDriveStore {
    const fetchOption = this.#options.fetch === undefined ? {} : { fetch: this.#options.fetch };
    const source = new GoogleTokenSource({ client, refreshToken, ...fetchOption }, initial);
    return new GoogleDriveStore({
      folderName: driveFolderName,
      libraryId: driveLibraryId,
      ...fetchOption,
      getAccessToken: async (options) => {
        try {
          return await source.getAccessToken(options);
        } catch (error) {
          if (error instanceof GoogleSignInError && error.reason === "revoked" && this.#refreshToken === refreshToken) {
            this.#disconnect();
            this.#email = "";
            this.#status = { state: "signed-out", message: error.message, email: "" };
            await this.#options.tokens.clear();
          }
          throw error;
        }
      },
    });
  }

  #disconnect(): void {
    this.#refreshToken = undefined;
    this.#store = undefined;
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
