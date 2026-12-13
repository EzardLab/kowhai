import { parseJson } from "@kowhai/core";
import { z } from "zod";

const tokenResponse = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
  token_type: z.string(),
});

const errorResponse = z.object({
  error: z.string(),
  error_description: z.string().optional(),
});

export type TokenResponse = z.infer<typeof tokenResponse>;
export type OAuthErrorResponse = z.infer<typeof errorResponse>;

export function parseTokenResponse(text: string): TokenResponse | undefined {
  const result = parseJson(tokenResponse, text);
  return result.ok ? result.value : undefined;
}

export function parseOAuthError(text: string): OAuthErrorResponse | undefined {
  const result = parseJson(errorResponse, text);
  return result.ok ? result.value : undefined;
}
