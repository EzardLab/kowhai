import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isExportFile, readExportFile } from "./zotero-files";

const pdf = (label: string): Uint8Array => new TextEncoder().encode(`%PDF-1.4\n% ${label}\n%%EOF\n`);

async function exportFolder(): Promise<{ readonly folder: string; readonly outside: string }> {
  const root = await mkdtemp(join(tmpdir(), "kowhai-zotero-files-"));
  const folder = join(root, "Exported Items");
  await mkdir(join(folder, "files", "7"), { recursive: true });
  await writeFile(join(folder, "files", "7", "Deep learning.pdf"), pdf("deep"));
  await writeFile(join(folder, "files", "7", "page.html"), "<html></html>");
  await writeFile(join(root, "secret.pdf"), pdf("secret"));
  return { folder, outside: join(root, "secret.pdf") };
}

describe("readExportFile", () => {
  it("reads a PDF the export lists by its path inside the export folder", async () => {
    const { folder } = await exportFolder();
    const read = await readExportFile(folder, "files/7/Deep learning.pdf");
    expect(read.ok && new TextDecoder().decode(read.bytes)).toContain("deep");
  });

  it("reads a path written with percent escapes", async () => {
    const { folder } = await exportFolder();
    expect((await readExportFile(folder, "files/7/Deep%20learning.pdf")).ok).toBe(true);
  });

  it("says a listed file is missing", async () => {
    const { folder } = await exportFolder();
    expect(await readExportFile(folder, "files/8/Gone.pdf")).toEqual({ ok: false, reason: "missing" });
  });

  it("refuses paths that leave the export folder", async () => {
    const { folder, outside } = await exportFolder();
    for (const path of ["../secret.pdf", "files/../../secret.pdf", outside, "file:///etc/passwd", "files/%2e%2e/%2e%2e/secret.pdf"]) {
      expect(await readExportFile(folder, path)).toEqual({ ok: false, reason: "outside" });
    }
  });

  it("refuses a link inside the folder that points outside it", async () => {
    const { folder, outside } = await exportFolder();
    await symlink(outside, join(folder, "files", "7", "link.pdf"));
    expect(await readExportFile(folder, "files/7/link.pdf")).toEqual({ ok: false, reason: "outside" });
  });

  it("refuses a file that is not a PDF", async () => {
    const { folder } = await exportFolder();
    expect(await readExportFile(folder, "files/7/page.html")).toEqual({ ok: false, reason: "not-pdf" });
  });
});

describe("isExportFile", () => {
  it("is true only for a file that holds the imported text, with or without a byte order mark", async () => {
    const { folder } = await exportFolder();
    const path = join(folder, "Exported Items.rdf");
    await writeFile(path, "\uFEFF<rdf:RDF/>");
    expect(await isExportFile(path, "<rdf:RDF/>")).toBe(true);
    expect(await isExportFile(path, "<rdf:RDF>other</rdf:RDF>")).toBe(false);
    expect(await isExportFile(join(folder, "missing.rdf"), "<rdf:RDF/>")).toBe(false);
    expect(await isExportFile(folder, "<rdf:RDF/>")).toBe(false);
  });
});
