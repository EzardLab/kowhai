import { parseJson } from "@kowhai/core";
import { z } from "zod";

export interface DriveAccount {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

export type AccountBindingCheck =
  | { readonly kind: "bind"; readonly account: DriveAccount }
  | { readonly kind: "same"; readonly account: DriveAccount }
  | { readonly kind: "other"; readonly bound: DriveAccount; readonly account: DriveAccount };

const bindingFile = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  email: z.string(),
  name: z.string(),
});

export function checkAccountBinding(bound: DriveAccount | undefined, account: DriveAccount): AccountBindingCheck {
  if (bound === undefined) {
    return { kind: "bind", account };
  }
  return bound.id === account.id ? { kind: "same", account } : { kind: "other", bound, account };
}

export function encodeAccountBinding(account: DriveAccount): string {
  return `${JSON.stringify({ version: 1, id: account.id, email: account.email, name: account.name })}\n`;
}

export function decodeAccountBinding(text: string): DriveAccount | undefined {
  const result = parseJson(bindingFile, text);
  return result.ok ? { id: result.value.id, email: result.value.email, name: result.value.name } : undefined;
}
