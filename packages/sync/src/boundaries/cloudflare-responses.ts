import { parseJson, type ParseResult } from "@kowhai/core";
import { z } from "zod";

const cloudFile = z.object({
  id: z.string().min(1),
  name: z.string(),
  version: z.string().min(1),
});

const cloudFileList = z.object({
  files: z.array(cloudFile),
});

const cloudPaper = z.object({
  id: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  version: z.string().min(1),
});

const cloudPaperList = z.object({
  papers: z.array(cloudPaper),
});

export type CloudFile = z.output<typeof cloudFile>;
export type CloudPaper = z.output<typeof cloudPaper>;

export function parseCloudFile(text: string): ParseResult<CloudFile> {
  return parseJson(cloudFile, text);
}

export function parseCloudFileList(text: string): ParseResult<{ readonly files: readonly CloudFile[] }> {
  return parseJson(cloudFileList, text);
}

export function parseCloudPaper(text: string): ParseResult<CloudPaper> {
  return parseJson(cloudPaper, text);
}

export function parseCloudPaperList(text: string): ParseResult<{ readonly papers: readonly CloudPaper[] }> {
  return parseJson(cloudPaperList, text);
}
