import { listAnnotations, listClaims, listMembers, listPapers, paperNote, type Annotation, type Claim, type Library, type Paper } from "@kowhai/core";
import { stringify } from "yaml";
import { toBibtex } from "./bibtex";
import { citationKeys } from "./citation-keys";
import {
  bibtexFile,
  cslJsonFile,
  exportFormat,
  exportFormatVersion,
  folderFor,
  manifestFile,
  membersFile,
  paperFiles,
  papersFolder,
  readmeFile,
  type Manifest,
} from "./format";
import { noteToMarkdown } from "./note-markdown";

export type ExportedFolder = ReadonlyMap<string, string>;

export interface ExportOptions {
  readonly viewerId: string;
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function yaml(value: unknown): string {
  return stringify(value, { lineWidth: 0, aliasDuplicateObjects: false });
}

function withoutUndefined(value: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined));
}

function cslJson(paper: Paper, key: string): Record<string, unknown> {
  const item: Record<string, unknown> = { ...paper.csl, id: key };
  if (paper.doi !== undefined && item["DOI"] === undefined) {
    item["DOI"] = paper.doi;
  }
  if (paper.arxivId !== undefined && item["URL"] === undefined) {
    item["URL"] = `https://arxiv.org/abs/${paper.arxivId}`;
  }
  return item;
}

function claimEntry(claim: Claim<"verified">): Record<string, unknown> {
  return withoutUndefined({
    id: claim.id,
    text: claim.text,
    page: claim.page,
    quote: claim.quote,
    jobId: claim.jobId,
    proposedAt: claim.proposedAt,
    verifiedBy: claim.verifiedBy,
    verifiedAt: claim.verifiedAt,
    originalText: claim.originalText,
  });
}

function annotationEntry(annotation: Annotation): Record<string, unknown> {
  return withoutUndefined({
    id: annotation.id,
    kind: annotation.kind,
    page: annotation.page,
    rects: annotation.rects,
    quote: annotation.quote,
    fontSize: annotation.fontSize,
    rotation: annotation.rotation,
    ink: annotation.ink,
    color: annotation.color,
    comment: annotation.comment,
    visibility: annotation.visibility,
    createdAt: annotation.createdAt,
    updatedAt: annotation.updatedAt,
    replies: annotation.replies,
  });
}

function memberFolderName(name: string): string | undefined {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug === "" ? undefined : slug;
}

function readme(papers: readonly Paper[], manifest: Manifest): string {
  const rows = manifest.papers.map((entry, index) => {
    const title = (papers[index]?.csl.title ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|");
    return `| ${title} | \`${entry.citationKey}\` | [${entry.folder}](${papersFolder}/${entry.folder}/) |`;
  });
  return [
    "# Kowhai library export",
    "",
    `Format \`${exportFormat}\` version ${String(exportFormatVersion)}. Every paper has a folder under \`${papersFolder}/\`. \`${cslJsonFile}\` and \`${bibtexFile}\` hold every paper's citation. Only claims a member verified are included.`,
    "",
    "| Title | Citation key | Folder |",
    "| --- | --- | --- |",
    ...rows,
    "",
  ].join("\n");
}

export function exportLibrary(library: Library, options: ExportOptions): ExportedFolder {
  const files = new Map<string, string>();
  const members = listMembers(library);
  const papers = listPapers(library);
  const keys = citationKeys(papers);
  const paperFolders = new Set<string>();
  const memberFolders = new Set<string>();
  const memberFolder = new Map(members.map((member) => [member.id, folderFor(memberFolderName(member.name) ?? member.id, memberFolders)]));
  const verified = new Map<string, Claim<"verified">[]>();
  for (const claim of listClaims(library)) {
    if (claim.state === "verified") {
      const list = verified.get(claim.paperId) ?? [];
      list.push(claim);
      verified.set(claim.paperId, list);
    }
  }

  const manifest: Manifest = {
    format: exportFormat,
    formatVersion: exportFormatVersion,
    papers: [],
    members: members.map((member) => ({ id: member.id, folder: memberFolder.get(member.id) ?? member.id })),
  };

  for (const paper of papers) {
    const citationKey = keys.get(paper.id) ?? paper.id;
    const folder = folderFor(citationKey, paperFolders);
    manifest.papers.push({ id: paper.id, folder, citationKey });
    const base = `${papersFolder}/${folder}`;
    files.set(
      `${base}/${paperFiles.metadata}`,
      json(
        withoutUndefined({
          id: paper.id,
          citationKey,
          csl: paper.csl,
          doi: paper.doi,
          arxivId: paper.arxivId,
          addedBy: paper.addedBy,
          addedAt: paper.addedAt,
          fromCandidate: paper.fromCandidate,
        }),
      ),
    );
    const pdf = withoutUndefined({ sha256: paper.sha256, driveFileId: paper.driveFileId, pageCount: paper.pageCount });
    if (Object.keys(pdf).length > 0) {
      files.set(`${base}/${paperFiles.pdf}`, json(pdf));
    }
    const note = paperNote(library, paper.id);
    const markdown = note === undefined ? "" : noteToMarkdown(note);
    if (markdown !== "") {
      files.set(`${base}/${paperFiles.notes}`, markdown);
    }
    const claims = verified.get(paper.id) ?? [];
    if (claims.length > 0) {
      files.set(`${base}/${paperFiles.claims}`, yaml(claims.map(claimEntry)));
    }
    const byAuthor = new Map<string, Annotation[]>();
    for (const annotation of listAnnotations(library, paper.id, options.viewerId)) {
      if (!memberFolder.has(annotation.authorId)) {
        memberFolder.set(annotation.authorId, folderFor(annotation.authorId, memberFolders));
        manifest.members.push({ id: annotation.authorId, folder: memberFolder.get(annotation.authorId) ?? annotation.authorId });
      }
      const list = byAuthor.get(annotation.authorId) ?? [];
      list.push(annotation);
      byAuthor.set(annotation.authorId, list);
    }
    for (const [authorId, annotations] of byAuthor) {
      files.set(`${base}/${paperFiles.annotations}/${memberFolder.get(authorId) ?? authorId}.yaml`, yaml(annotations.map(annotationEntry)));
    }
  }

  files.set(manifestFile, json(manifest));
  files.set(membersFile, json(members));
  files.set(cslJsonFile, json(papers.map((paper) => cslJson(paper, keys.get(paper.id) ?? paper.id))));
  files.set(bibtexFile, toBibtex(papers, keys));
  files.set(readmeFile, readme(papers, manifest));
  return new Map([...files.entries()].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)));
}
