import { parseJson, type ParseResult } from "@kowhai/core";
import { z } from "zod";

const driveFile = z.object({
  id: z.string().min(1),
  name: z.string(),
  version: z.string().min(1),
});

const driveItem = z.object({
  id: z.string().min(1),
  name: z.string(),
  version: z.string().min(1),
  parents: z.array(z.string()).default([]),
  appProperties: z.record(z.string(), z.string()).default({}),
});

const driveFileMetadata = driveFile.extend({ trashed: z.boolean().optional() });

const driveFolder = z.object({
  id: z.string().min(1),
  name: z.string(),
});

const itemList = z.object({
  files: z.array(driveItem),
  nextPageToken: z.string().optional(),
});

const folderList = z.object({
  files: z.array(driveFolder),
});

const driveAbout = z.object({
  user: z.object({
    permissionId: z.string().min(1),
    emailAddress: z.string().optional(),
    displayName: z.string().optional(),
  }),
});

export type DriveAbout = z.output<typeof driveAbout>;
export type DriveFile = z.output<typeof driveFile>;
export type DriveListedItem = z.output<typeof driveItem>;
export type DriveItemList = z.output<typeof itemList>;
export type DriveFolder = z.output<typeof driveFolder>;

export function parseDriveFile(text: string): ParseResult<DriveFile> {
  return parseJson(driveFile, text);
}

export function parseDriveItem(text: string): ParseResult<DriveListedItem> {
  return parseJson(driveItem, text);
}

export function parseDriveItemList(text: string): ParseResult<DriveItemList> {
  return parseJson(itemList, text);
}

export function parseDriveFileMetadata(text: string): ParseResult<z.output<typeof driveFileMetadata>> {
  return parseJson(driveFileMetadata, text);
}

export function parseDriveFolder(text: string): ParseResult<DriveFolder> {
  return parseJson(driveFolder, text);
}

export function parseDriveFolderList(text: string): ParseResult<{ readonly files: readonly DriveFolder[] }> {
  return parseJson(folderList, text);
}

export function parseDriveAbout(text: string): ParseResult<DriveAbout> {
  return parseJson(driveAbout, text);
}
