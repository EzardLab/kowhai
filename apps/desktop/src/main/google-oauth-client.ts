export interface GoogleOAuthClient {
  readonly clientId: string;
  readonly clientSecret: string;
}

const clientIdPattern = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

export function googleOAuthClientFrom(values: {
  readonly clientId: string | undefined;
  readonly clientSecret: string | undefined;
}): GoogleOAuthClient | undefined {
  const clientId = values.clientId?.trim() ?? "";
  const clientSecret = values.clientSecret?.trim() ?? "";
  if (!clientIdPattern.test(clientId) || clientSecret === "") {
    return undefined;
  }
  return { clientId, clientSecret };
}
