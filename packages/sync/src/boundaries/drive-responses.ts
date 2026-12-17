import { parseJson, type ParseResult } from "@kowhai/core";
import { z } from "zod";

const driveFile = z.object({
  id: z.string().min(1),
  name: z.string(),
  version: z.string().min(1),
});

const driveFileMetadata = driveFile.extend({ trashed: z.boolean().optional() });

const driveFolder = z.object({
  id: z.string().min(1),
  name: z.string(),
});

const fileList = z.object({
  files: z.array(driveFile),
  nextPageToken: z.string().optional(),
});

const folderList = z.object({
  files: z.array(driveFolder),
});

const drivePaperFile = driveFile.extend({
  appProperties: z.record(z.string(), z.string()).optional(),
});

const paperFileList = z.object({
  files: z.array(drivePaperFile),
  nextPageToken: z.string().optional(),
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
export type DriveFileList = z.output<typeof fileList>;
export type DriveFolder = z.output<typeof driveFolder>;
export type DrivePaperFile = z.output<typeof drivePaperFile>;
export type DrivePaperFileList = z.output<typeof paperFileList>;

export function parseDriveFile(text: string): ParseResult<DriveFile> {
  return parseJson(driveFile, text);
}

export function parseDriveFileList(text: string): ParseResult<DriveFileList> {
  return parseJson(fileList, text);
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

export function parseDrivePaperFile(text: string): ParseResult<DrivePaperFile> {
  return parseJson(drivePaperFile, text);
}

export function parseDrivePaperFileList(text: string): ParseResult<DrivePaperFileList> {
  return parseJson(paperFileList, text);
}
