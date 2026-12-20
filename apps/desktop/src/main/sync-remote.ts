import { join } from "node:path";
import { CloudflareStore, LocalFolderStore, LocalPaperFiles, type RemotePaperFiles, type RemoteStore } from "@kowhai/sync";

export type SyncChoice =
  | { readonly kind: "drive" }
  | { readonly kind: "folder"; readonly folder: string }
  | { readonly kind: "cloud"; readonly baseUrl: string; readonly token: string; readonly libraryId: string };

export type SyncChoiceResult = { readonly ok: true; readonly choice: SyncChoice } | { readonly ok: false; readonly message: string };

export interface SyncStores {
  readonly mode: "folder" | "cloud";
  readonly store: RemoteStore;
  readonly paperStore: RemotePaperFiles;
}

const defaultLibraryId = "personal";
const shortestToken = 16;
const localHosts: readonly string[] = ["localhost", "127.0.0.1"];

function setting(env: Readonly<Record<string, string | undefined>>, name: string): string | undefined {
  const value = env[name];
  return value === undefined || value === "" ? undefined : value;
}

function refuse(message: string): SyncChoiceResult {
  return { ok: false, message };
}

function cloudAddress(text: string): URL | undefined {
  if (!URL.canParse(text)) {
    return undefined;
  }
  const url = new URL(text);
  if (url.username !== "" || url.password !== "") {
    return undefined;
  }
  if (url.protocol === "https:") {
    return url;
  }
  return url.protocol === "http:" && localHosts.includes(url.hostname) ? url : undefined;
}

function cloudChoice(env: Readonly<Record<string, string | undefined>>, address: string | undefined, token: string | undefined): SyncChoiceResult {
  if (address === undefined || token === undefined) {
    return refuse("The Kowhai cloud needs both KOWHAI_SYNC_URL and KOWHAI_SYNC_TOKEN.");
  }
  const url = cloudAddress(address);
  if (url === undefined) {
    return refuse("KOWHAI_SYNC_URL must be an https address, or http on localhost or 127.0.0.1, without a user name.");
  }
  if (token.length < shortestToken || !/^[\x21-\x7e]+$/u.test(token)) {
    return refuse(`KOWHAI_SYNC_TOKEN must be at least ${String(shortestToken)} characters with no spaces.`);
  }
  const libraryId = setting(env, "KOWHAI_SYNC_LIBRARY") ?? defaultLibraryId;
  if (!/^[A-Za-z0-9_-]{1,64}$/u.test(libraryId)) {
    return refuse("KOWHAI_SYNC_LIBRARY may hold only letters, digits, - and _, at most 64 of them.");
  }
  return { ok: true, choice: { kind: "cloud", baseUrl: url.href, token, libraryId } };
}

export function syncChoiceOf(env: Readonly<Record<string, string | undefined>>): SyncChoiceResult {
  const folder = setting(env, "KOWHAI_SYNC_FOLDER");
  const address = setting(env, "KOWHAI_SYNC_URL");
  const token = setting(env, "KOWHAI_SYNC_TOKEN");
  const wantsCloud = address !== undefined || token !== undefined;
  if (folder !== undefined && wantsCloud) {
    return refuse("Set either KOWHAI_SYNC_FOLDER or KOWHAI_SYNC_URL with KOWHAI_SYNC_TOKEN, not both.");
  }
  if (folder !== undefined) {
    return { ok: true, choice: { kind: "folder", folder } };
  }
  return wantsCloud ? cloudChoice(env, address, token) : { ok: true, choice: { kind: "drive" } };
}

export function syncStoresFor(choice: SyncChoice): SyncStores | undefined {
  switch (choice.kind) {
    case "drive":
      return undefined;
    case "folder":
      return { mode: "folder", store: new LocalFolderStore(choice.folder), paperStore: new LocalPaperFiles(join(choice.folder, "papers")) };
    case "cloud": {
      const store = new CloudflareStore({ baseUrl: choice.baseUrl, libraryId: choice.libraryId, token: choice.token });
      return { mode: "cloud", store, paperStore: store };
    }
  }
}
