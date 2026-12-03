import { UpstreamError } from "./errors.js";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const REQUEST_TIMEOUT_MS = 8000;

const defaultFetch: FetchLike = (input, init) => fetch(input, init);

export function resolveFetch(fetchImpl?: FetchLike): FetchLike {
  return fetchImpl ?? defaultFetch;
}

export async function fetchJson(
  fetchImpl: FetchLike,
  url: string,
  serviceName: string,
  options?: { notFoundAsNull?: boolean },
): Promise<unknown | null> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { accept: "application/json" },
    });
  } catch {
    throw new UpstreamError(`${serviceName} could not be reached.`);
  }

  if (options?.notFoundAsNull && response.status === 404) return null;
  if (!response.ok) {
    throw new UpstreamError(`${serviceName} returned an error.`);
  }

  try {
    return await response.json();
  } catch {
    throw new UpstreamError(`${serviceName} returned an unreadable response.`);
  }
}
