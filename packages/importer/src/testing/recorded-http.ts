import { parseJson } from "@kowhai/core";
import { z } from "zod";
import type { HttpGet } from "../http";

export const recordingSchema = z.object({
  url: z.string(),
  accept: z.string(),
  status: z.number().int(),
  contentType: z.string(),
  body: z.string(),
  recordedAt: z.string(),
  source: z.enum(["recorded", "hand-written"]),
});

export type Recording = z.infer<typeof recordingSchema>;

export function readRecording(text: string): Recording {
  const parsed = parseJson(recordingSchema, text);
  if (!parsed.ok) {
    throw new Error(`Bad recording: ${parsed.error}`);
  }
  return parsed.value;
}

export interface ReplayHttp {
  readonly get: HttpGet;
  readonly requests: readonly { readonly url: string; readonly headers: Readonly<Record<string, string>> }[];
}

export function replayHttp(recordings: readonly Recording[]): ReplayHttp {
  const requests: { url: string; headers: Readonly<Record<string, string>> }[] = [];
  return {
    requests,
    get: (url, headers) => {
      requests.push({ url, headers });
      const match = recordings.find((recording) => recording.url.toLowerCase() === url.toLowerCase());
      if (match === undefined) {
        return Promise.reject(new Error(`No recording for ${url}`));
      }
      return Promise.resolve({ status: match.status, contentType: match.contentType, body: match.body });
    },
  };
}
