import { readFileSync } from "node:fs";
import type { HttpGet } from "@kowhai/importer";

export interface LookupRecording {
  readonly url: string;
  readonly status: number;
  readonly contentType: string;
  readonly body: string;
}

function isRecording(value: unknown): value is LookupRecording {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record["url"] === "string" &&
    typeof record["status"] === "number" &&
    Number.isInteger(record["status"]) &&
    typeof record["contentType"] === "string" &&
    typeof record["body"] === "string"
  );
}

export function parseLookupRecordings(text: string): readonly LookupRecording[] {
  const value: unknown = JSON.parse(text);
  if (!Array.isArray(value) || !value.every(isRecording)) {
    throw new Error("Lookup recordings must be a JSON array of { url, status, contentType, body }");
  }
  return value;
}

export function replayLookupHttp(recordings: readonly LookupRecording[]): HttpGet {
  return (url) => {
    const match = recordings.find((recording) => recording.url.toLowerCase() === url.toLowerCase());
    if (match === undefined) {
      return Promise.reject(new Error(`No recording for ${url}`));
    }
    return Promise.resolve({ status: match.status, contentType: match.contentType, body: match.body });
  };
}

export function readLookupRecordings(path: string): HttpGet {
  return replayLookupHttp(parseLookupRecordings(readFileSync(path, "utf8")));
}
