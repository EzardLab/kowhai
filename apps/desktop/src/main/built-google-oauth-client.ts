import { googleOAuthClientFrom, type GoogleOAuthClient } from "./google-oauth-client";

declare const __KOWHAI_GOOGLE_OAUTH_CLIENT_ID__: string;
declare const __KOWHAI_GOOGLE_OAUTH_CLIENT_SECRET__: string;

export function builtGoogleOAuthClient(): GoogleOAuthClient | undefined {
  return googleOAuthClientFrom({
    clientId: __KOWHAI_GOOGLE_OAUTH_CLIENT_ID__,
    clientSecret: __KOWHAI_GOOGLE_OAUTH_CLIENT_SECRET__,
  });
}
