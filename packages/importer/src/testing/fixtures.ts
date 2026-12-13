import { readFileSync } from "node:fs";
import { readRecording, type Recording } from "./recorded-http";

const root = new URL("../../test/fixtures/", import.meta.url);

export function fixtureText(path: string): string {
  return readFileSync(new URL(path, root), "utf8");
}

export function doiOrgRecording(name: string): Recording {
  return readRecording(fixtureText(`doi-org/${name}.json`));
}
