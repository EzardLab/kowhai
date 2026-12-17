import { z } from "zod";

export const exportFormat = "kowhai-library-folder";
export const exportFormatVersion = 1;

export const manifestFile = "kowhai-export.json";
export const membersFile = "members.json";
export const cslJsonFile = "library.json";
export const bibtexFile = "library.bib";
export const readmeFile = "README.md";
export const papersFolder = "papers";

export const paperFiles = {
  metadata: "metadata.json",
  pdf: "pdf.json",
  notes: "notes.md",
  claims: "claims.yaml",
  annotations: "annotations",
} as const;

const id = z.string().min(1);
const time = z.string().min(1);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const page = z.number().int().nonnegative();
const quote = z.strictObject({ exact: z.string().min(1), prefix: z.string(), suffix: z.string() });
const folderName = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/).refine((name) => name !== "." && name !== "..");

export const manifestSchema = z.strictObject({
  format: z.literal(exportFormat),
  formatVersion: z.literal(exportFormatVersion),
  papers: z.array(z.strictObject({ id, folder: folderName, citationKey: z.string().regex(/^[A-Za-z0-9_:-]+$/) })),
  members: z.array(z.strictObject({ id, folder: folderName })),
});

export const membersFileSchema = z.array(z.strictObject({ id, name: z.string().min(1), color, addedAt: time }));

export const metadataSchema = z.strictObject({
  id,
  citationKey: z.string().min(1),
  csl: z.looseObject({ type: z.string().min(1), title: z.string().min(1) }),
  doi: z.string().optional(),
  arxivId: z.string().optional(),
  addedBy: id,
  addedAt: time,
  fromCandidate: id.optional(),
});

export const pdfSchema = z
  .strictObject({
    sha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
    driveFileId: z.string().min(1).optional(),
    pageCount: z.number().int().positive().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "pdf.json is written only when the paper has a file");

export const claimsFileSchema = z
  .array(
    z.strictObject({
      id,
      text: z.string().min(1),
      page,
      quote,
      jobId: id,
      proposedAt: time,
      verifiedBy: id,
      verifiedAt: time,
      originalText: z.string().optional(),
    }),
  )
  .min(1);

export const annotationsFileSchema = z
  .array(
    z.strictObject({
      id,
      kind: z.enum(["highlight", "underline", "note", "text", "image", "ink"]),
      page,
      rects: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])),
      quote: quote.optional(),
      fontSize: z.number().positive().optional(),
      rotation: z.number().optional(),
      ink: z
        .strictObject({
          width: z.number().positive(),
          paths: z
            .array(
              z
                .array(z.number())
                .min(2)
                .refine((points) => points.length % 2 === 0, "An ink path is a list of x, y pairs"),
            )
            .min(1),
        })
        .optional(),
      color,
      comment: z.string(),
      visibility: z.enum(["team", "private"]),
      createdAt: time,
      updatedAt: time,
      replies: z.array(z.strictObject({ id, authorId: id, text: z.string().min(1), createdAt: time })),
    }),
  )
  .min(1);

export const cslJsonSchema = z.array(z.looseObject({ id: z.string().min(1), type: z.string().min(1), title: z.string().min(1) }));

export type Manifest = z.infer<typeof manifestSchema>;

export function folderFor(id: string, used: Set<string>): string {
  const plain = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(id) && id !== "." && id !== ".." ? id : `${id.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^[._-]+/, "").slice(0, 60) || "item"}-${fnv1a(id)}`;
  let name = plain;
  let extra = 2;
  while (used.has(name.toLowerCase())) {
    name = `${plain}-${String(extra)}`;
    extra += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (const char of text) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
