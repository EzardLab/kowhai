import { realpath, readFile, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

export const largestPdfBytes = 500 * 1024 * 1024;

const pdfMarker = "%PDF-";
const markerWindow = 1024;

export type ExportFileRead =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly reason: "missing" | "outside" | "not-pdf" | "too-large" };

function inside(folder: string, target: string): boolean {
  const between = relative(folder, target);
  return between !== "" && !between.startsWith(`..${sep}`) && between !== ".." && !isAbsolute(between);
}

function candidates(path: string): string[] {
  const forms = [path];
  try {
    const decoded = decodeURIComponent(path);
    if (decoded !== path) {
      forms.push(decoded);
    }
  } catch {
    return forms;
  }
  return forms;
}

function looksLikePdf(bytes: Uint8Array): boolean {
  return Buffer.from(bytes.subarray(0, markerWindow)).includes(pdfMarker, 0, "latin1");
}

async function readOne(folder: string, path: string): Promise<ExportFileRead> {
  if (isAbsolute(path) || /^[a-z][a-z0-9+.-]*:/i.test(path) || path.includes("\0")) {
    return { ok: false, reason: "outside" };
  }
  const target = resolve(folder, path);
  if (!inside(folder, target)) {
    return { ok: false, reason: "outside" };
  }
  let real: string;
  try {
    real = await realpath(target);
  } catch {
    return { ok: false, reason: "missing" };
  }
  if (!inside(await realpath(folder), real)) {
    return { ok: false, reason: "outside" };
  }
  const info = await stat(real);
  if (!info.isFile()) {
    return { ok: false, reason: "missing" };
  }
  if (info.size > largestPdfBytes) {
    return { ok: false, reason: "too-large" };
  }
  const bytes = new Uint8Array(await readFile(real));
  return looksLikePdf(bytes) ? { ok: true, bytes } : { ok: false, reason: "not-pdf" };
}

export async function readExportFile(folder: string, path: string): Promise<ExportFileRead> {
  const failures: ExportFileRead[] = [];
  for (const form of candidates(path)) {
    const read = await readOne(folder, form);
    if (read.ok) {
      return read;
    }
    failures.push(read);
  }
  return failures.find((failure) => !failure.ok && failure.reason === "outside") ?? failures[0] ?? { ok: false, reason: "missing" };
}

const largestExportBytes = 200 * 1024 * 1024;

const withoutBom = (text: string): string => (text.startsWith("\uFEFF") ? text.slice(1) : text);

export async function isExportFile(path: string, text: string): Promise<boolean> {
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size > largestExportBytes) {
      return false;
    }
    return withoutBom(await readFile(path, "utf8")) === withoutBom(text);
  } catch {
    return false;
  }
}
