import type { Paper } from "@kowhai/core";
import { pinyin } from "pinyin-pro";
import { cslNames, cslYear, type CslName } from "./csl-fields";

const stopWords = new Set(["a", "an", "the", "on", "of", "in", "for", "and", "to", "with", "from", "by", "at", "towards", "toward"]);

function ascii(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const han = /\p{Script=Han}/u;

const traditionalSurnames: ReadonlyMap<string, string> = new Map([
  ["尉遲", "尉迟"],
  ["長孫", "长孙"],
  ["萬俟", "万俟"],
  ["澹臺", "澹台"],
  ["單", "单"],
  ["區", "区"],
  ["樂", "乐"],
  ["繆", "缪"],
  ["員", "员"],
  ["賁", "贲"],
  ["蓋", "盖"],
  ["車", "车"],
]);

function asSimplifiedSurname(name: string): string {
  for (const [traditional, simplified] of traditionalSurnames) {
    if (name.startsWith(traditional)) {
      return simplified + name.slice(traditional.length);
    }
  }
  return name;
}

function romanized(text: string, surname: "head" | "off" = "off"): string {
  return han.test(text) ? pinyin(text, { toneType: "none", type: "array", nonZh: "consecutive", surname }).join(" ") : text;
}

function firstHanSyllables(title: string): string {
  const characters = (title.match(/\p{Script=Han}/gu) ?? []).slice(0, 2).join("");
  return ascii(romanized(characters)).replace(/ /g, "");
}

function firstWord(title: string): string {
  const words = ascii(title).split(" ").filter((word) => word !== "");
  return words.find((word) => !stopWords.has(word)) ?? words[0] ?? firstHanSyllables(title);
}

function familyName(author: CslName | undefined): string {
  const name = author?.family ?? author?.literal ?? author?.given ?? "";
  return ascii(romanized(asSimplifiedSurname(name), "head")).replace(/ /g, "");
}

function baseKey(paper: Paper): string {
  const author = cslNames(paper.csl, "author")[0];
  const name = familyName(author);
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
