import { parseJsonText, parseYamlText } from "../boundaries/parse-text";
import {
  annotationsFileSchema,
  bibtexFile,
  claimsFileSchema,
  cslJsonFile,
  cslJsonSchema,
  manifestFile,
  manifestSchema,
  membersFile,
  membersFileSchema,
  metadataSchema,
  paperFiles,
  papersFolder,
  pdfSchema,
  readmeFile,
} from "./format";

export type FolderCheck = { readonly ok: true } | { readonly ok: false; readonly problems: readonly string[] };

const topLevel = new Set([manifestFile, membersFile, cslJsonFile, bibtexFile, readmeFile]);

function bibtexKeys(text: string): string[] {
  return [...text.matchAll(/^@[a-z]+\{([^,\s]+),$/gm)].map((match) => match[1] ?? "");
}

function balancedBraces(text: string): boolean {
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === "\\") {
      index += 1;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth < 0) {
        return false;
      }
    }
  }
  return depth === 0;
}

export function checkExportFolder(files: ReadonlyMap<string, string>): FolderCheck {
  const problems: string[] = [];
  const read = (path: string): string | undefined => {
    const text = files.get(path);
    if (text === undefined) {
      problems.push(`${path} is missing`);
    }
    return text;
  };

  const manifestText = read(manifestFile);
  const manifest = manifestText === undefined ? undefined : parseJsonText(manifestSchema, manifestText);
  if (manifest !== undefined && !manifest.ok) {
    problems.push(`${manifestFile}: ${manifest.error}`);
  }
  const membersText = read(membersFile);
  const members = membersText === undefined ? undefined : parseJsonText(membersFileSchema, membersText);
  if (members !== undefined && !members.ok) {
    problems.push(`${membersFile}: ${members.error}`);
  }
  const cslText = read(cslJsonFile);
  const csl = cslText === undefined ? undefined : parseJsonText(cslJsonSchema, cslText);
  if (csl !== undefined && !csl.ok) {
    problems.push(`${cslJsonFile}: ${csl.error}`);
  }
  const bibtex = read(bibtexFile);
  read(readmeFile);
  if (manifest?.ok !== true) {
    return { ok: false, problems };
  }

  const memberFolders = new Map(manifest.value.members.map((member) => [member.folder, member.id]));
  if (members?.ok === true) {
    for (const member of members.value) {
      if (!manifest.value.members.some((entry) => entry.id === member.id)) {
        problems.push(`${membersFile}: member ${member.id} is not in ${manifestFile}`);
      }
    }
  }
  const folders = new Map(manifest.value.papers.map((paper) => [paper.folder, paper]));
  if (folders.size !== manifest.value.papers.length) {
    problems.push(`${manifestFile}: two papers share a folder`);
  }
  const keys = manifest.value.papers.map((paper) => paper.citationKey);
  if (new Set(keys).size !== keys.length) {
    problems.push(`${manifestFile}: two papers share a citation key`);
  }
  if (csl?.ok === true) {
    const cslIds = csl.value.map((item) => item.id).sort();
    if (cslIds.join("\n") !== [...keys].sort().join("\n")) {
      problems.push(`${cslJsonFile}: its ids are not the papers' citation keys`);
    }
  }
  if (bibtex !== undefined) {
    if ([...bibtexKeys(bibtex)].sort().join("\n") !== [...keys].sort().join("\n")) {
      problems.push(`${bibtexFile}: its entries are not the papers' citation keys`);
    }
    if (!balancedBraces(bibtex)) {
      problems.push(`${bibtexFile}: braces do not balance`);
    }
  }

  for (const paper of manifest.value.papers) {
    const base = `${papersFolder}/${paper.folder}`;
    const metadataText = read(`${base}/${paperFiles.metadata}`);
    if (metadataText !== undefined) {
      const metadata = parseJsonText(metadataSchema, metadataText);
      if (!metadata.ok) {
        problems.push(`${base}/${paperFiles.metadata}: ${metadata.error}`);
      } else if (metadata.value.id !== paper.id || metadata.value.citationKey !== paper.citationKey) {
        problems.push(`${base}/${paperFiles.metadata}: id or citation key differs from ${manifestFile}`);
      }
    }
  }

  for (const [path, text] of files) {
    if (topLevel.has(path)) {
      continue;
    }
    const parts = path.split("/");
    const folder = parts[1] ?? "";
    if (parts[0] !== papersFolder || !folders.has(folder)) {
      problems.push(`${path} is not part of the format`);
      continue;
    }
    const rest = parts.slice(2).join("/");
    if (rest === paperFiles.metadata) {
      continue;
    }
    if (rest === paperFiles.pdf) {
      const pdf = parseJsonText(pdfSchema, text);
      if (!pdf.ok) {
        problems.push(`${path}: ${pdf.error}`);
      }
    } else if (rest === paperFiles.notes) {
      if (text.trim() === "") {
        problems.push(`${path} is empty`);
      }
    } else if (rest === paperFiles.claims) {
      const claims = parseYamlText(claimsFileSchema, text);
      if (!claims.ok) {
        problems.push(`${path}: ${claims.error}`);
      }
    } else if (parts.length === 4 && parts[2] === paperFiles.annotations && parts[3]?.endsWith(".yaml") === true) {
      const member = parts[3].slice(0, -".yaml".length);
      if (!memberFolders.has(member)) {
        problems.push(`${path}: no member with folder ${member}`);
      }
      const annotations = parseYamlText(annotationsFileSchema, text);
      if (!annotations.ok) {
        problems.push(`${path}: ${annotations.error}`);
      }
    } else {
      problems.push(`${path} is not part of the format`);
    }
  }

  return problems.length === 0 ? { ok: true } : { ok: false, problems };
}
