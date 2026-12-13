export interface HttpResponse {
  readonly status: number;
  readonly contentType: string;
  readonly body: string;
}

export type HttpGet = (url: string, headers: Readonly<Record<string, string>>) => Promise<HttpResponse>;

export const userAgent = "Kowhai/0.0 (https://github.com/EzardShih/kowhai)";

export function fetchHttp(fetchImpl: typeof fetch = fetch, timeoutMs = 15_000): HttpGet {
  return async (url, headers) => {
    const response = await fetchImpl(url, {
      headers: { "user-agent": userAgent, ...headers },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return {
      status: response.status,
      contentType: response.headers.get("content-type") ?? "",
      body: await response.text(),
    };
  };
}
