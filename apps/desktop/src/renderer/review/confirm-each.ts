import type { ReviewOutcome } from "../../shared/review";

export interface ConfirmFailures {
  readonly count: number;
  readonly message: string;
}

async function failureOf(outcome: Promise<ReviewOutcome>): Promise<string | null> {
  try {
    const result = await outcome;
    return result.ok ? null : result.message;
  } catch (reason) {
    return String(reason);
  }
}

export async function confirmEach(ids: readonly string[], confirm: (id: string) => Promise<ReviewOutcome>): Promise<ConfirmFailures | null> {
  const messages: string[] = [];
  for (const id of ids) {
    const message = await failureOf(confirm(id));
    if (message !== null) {
      messages.push(message);
    }
  }
  const [first] = messages;
  return first === undefined ? null : { count: messages.length, message: first };
}
