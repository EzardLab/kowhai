import { collapseWhitespace } from "@kowhai/reader-bridge";
import { createPendingStore, type PendingStore } from "../reader/pending-store";

export interface AgentAsk {
  readonly paperId: string;
  readonly title: string;
  readonly page: number;
  readonly quote: string;
}

export const agentAsks: PendingStore<AgentAsk> = createPendingStore<AgentAsk>();

export const maxQuoteLength = 600;

const keptWhitespace = new Set(["\t", "\n", "\r"]);

export function isControlCharacter(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return !keptWhitespace.has(char) && (code < 0x20 || (code >= 0x7f && code <= 0x9f));
}

function clean(text: string): string {
  return collapseWhitespace(Array.from(text).filter((char) => !isControlCharacter(char)).join(""));
}

function shortened(text: string): string {
  const chars = Array.from(text);
  return chars.length > maxQuoteLength ? `${chars.slice(0, maxQuoteLength).join("")}…` : text;
}

export function askPrompt({ paperId, title, page, quote }: AgentAsk): string {
  return [
    `我在 Kowhai 讀論文「${clean(title)}」（書庫 id：${paperId}），`,
    `第 ${page + 1} 頁有這段文字：「${shortened(clean(quote))}」。`,
    `需要更多內容時，用 kowhai-library 讀這篇論文（用法見 KOWHAI.md）。`,
    "我的問題：",
  ].join("");
}

const quietMs = 800;
const longestWaitMs = 15_000;

export interface TypingClock {
  readonly startedAt: number;
  readonly lastOutputAt: number | null;
  readonly now: number;
}

export function readyToType({ startedAt, lastOutputAt, now }: TypingClock): boolean {
  if (now - startedAt >= longestWaitMs) {
    return true;
  }
  return lastOutputAt !== null && now - lastOutputAt >= quietMs;
}
