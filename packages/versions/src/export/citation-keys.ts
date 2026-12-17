import type { Paper } from "@kowhai/core";
import { cslNames, cslYear } from "./csl-fields";

const stopWords = new Set(["a", "an", "the", "on", "of", "in", "for", "and", "to", "with", "from", "by", "at", "towards", "toward"]);

function ascii(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function firstWord(title: string): string {
  const words = ascii(title).split(" ").filter((word) => word !== "");
  return words.find((word) => !stopWords.has(word)) ?? words[0] ?? "";
}

function baseKey(paper: Paper): string {
  const author = cslNames(paper.csl, "author")[0];
  const name = ascii(author?.family ?? author?.literal ?? author?.given ?? "").replace(/ /g, "");
  const year = cslYear(paper.csl) ?? "";
  const word = firstWord(paper.csl.title);
  const key = name !== "" ? `${name}${year}${word}` : word !== "" ? `${word}${year}` : `paper${year}`;
  return key.slice(0, 60);
}

function suffix(index: number): string {
  let value = index;
  let text = "";
  do {
    text = String.fromCharCode(97 + (value % 26)) + text;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return text;
}

export function citationKeys(papers: readonly Paper[]): ReadonlyMap<string, string> {
  const byBase = new Map<string, Paper[]>();
  for (const paper of papers) {
    const base = baseKey(paper);
    const group = byBase.get(base) ?? [];
    group.push(paper);
    byBase.set(base, group);
  }
  const keys = new Map<string, string>();
  const used = new Set<string>();
  for (const [base, group] of byBase) {
    group.forEach((paper, index) => {
      let key = group.length === 1 ? base : `${base}${suffix(index)}`;
      let extra = 0;
      while (used.has(key)) {
        key = `${base}${suffix(group.length + extra)}`;
        extra += 1;
      }
      used.add(key);
      keys.set(paper.id, key);
    });
  }
  return keys;
}
