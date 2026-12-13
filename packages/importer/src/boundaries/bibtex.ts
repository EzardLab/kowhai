import * as citationJs from "@citation-js/core";
import "@citation-js/plugin-bibtex";

export interface BibtexChunk {
  readonly kind: string;
  readonly label: string;
  readonly text: string;
}

export interface BibtexItems {
  readonly items: readonly unknown[];
  readonly problems: readonly { readonly where: string; readonly message: string }[];
}

const logger: unknown = Reflect.get(citationJs, "logger");
if (typeof logger === "object" && logger !== null) {
  Reflect.set(logger, "level", "silent");
}

function readEntry(text: string, start: number): { readonly kind: string; readonly end: number } | undefined {
  const head = /^@\s*([A-Za-z]+)\s*([{(])/.exec(text.slice(start));
  if (head === null) {
    return undefined;
  }
  const kind = (head[1] ?? "").toLowerCase();
  const closer = head[2] === "{" ? "}" : ")";
  let depth = 0;
  for (let index = start + head[0].length; index < text.length; index += 1) {
    const char = text[index];
    if (char === "{") {
      depth += 1;
    } else if (char === "}" && depth > 0) {
      depth -= 1;
    } else if (char === closer && depth === 0) {
      return { kind, end: index + 1 };
    }
  }
  return { kind, end: text.length };
}

export function splitBibtex(text: string): BibtexChunk[] {
  const chunks: BibtexChunk[] = [];
  let index = text.indexOf("@");
  while (index >= 0) {
    const entry = readEntry(text, index);
    if (entry === undefined) {
      index = text.indexOf("@", index + 1);
      continue;
    }
    const chunk = text.slice(index, entry.end);
    const label = /^@\s*[A-Za-z]+\s*[{(]\s*([^,\s]*)/.exec(chunk)?.[1] ?? "";
    chunks.push({ kind: entry.kind, label, text: chunk });
    index = text.indexOf("@", entry.end);
  }
  return chunks;
}

function parse(text: string): unknown[] {
  return citationJs.plugins.input.chain(text, {
    forceType: "@biblatex/text",
    generateGraph: false,
    maxChainLength: 10,
    strict: true,
    target: "@csl/list+object",
  });
}

function message(error: unknown): string {
  return error instanceof Error ? error.message.split("\n")[0] ?? "Could not read entry" : "Could not read entry";
}

export function readBibtex(text: string): BibtexItems {
  try {
    return { items: parse(text), problems: [] };
  } catch {
    const chunks = splitBibtex(text);
    const prelude = chunks
      .filter((chunk) => chunk.kind === "string" || chunk.kind === "preamble")
      .map((chunk) => chunk.text)
      .join("\n");
    const items: unknown[] = [];
    const problems: { where: string; message: string }[] = [];
    for (const chunk of chunks) {
      if (chunk.kind === "string" || chunk.kind === "preamble" || chunk.kind === "comment") {
        continue;
      }
      try {
        items.push(...parse(`${prelude}\n${chunk.text}`));
      } catch (error) {
        problems.push({ where: chunk.label === "" ? `@${chunk.kind}` : chunk.label, message: message(error) });
      }
    }
    return { items, problems };
  }
}
