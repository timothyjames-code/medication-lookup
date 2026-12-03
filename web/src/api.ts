import type { DrugLabel, DrugSearchResponse, DrugSearchResult } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSearchResult(value: unknown): value is DrugSearchResult {
  return (
    isRecord(value) &&
    typeof value.rxcui === "string" &&
    typeof value.name === "string" &&
    (typeof value.termType === "string" || value.termType === null)
  );
}

function isSearchResponse(value: unknown): value is DrugSearchResponse {
  return isRecord(value) && typeof value.query === "string" && Array.isArray(value.results) && value.results.every(isSearchResult);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isNullableString(value: unknown): value is string | null {
  return typeof value === "string" || value === null;
}

function isDrugLabel(value: unknown): value is DrugLabel {
  return (
    isRecord(value) &&
    typeof value.rxcui === "string" &&
    typeof value.name === "string" &&
    (typeof value.termType === "string" || value.termType === null) &&
    isStringArray(value.brandNames) &&
    isStringArray(value.genericNames) &&
    isNullableString(value.manufacturer) &&
    isNullableString(value.indications) &&
    isNullableString(value.warnings) &&
    isNullableString(value.dosage) &&
    typeof value.labelFound === "boolean" &&
    (value.labelMatch === "rxcui" || value.labelMatch === "generic-name" || value.labelMatch === null)
  );
}

async function readError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.error === "string" && body.error.trim()) {
      return body.error;
    }
  } catch {
    return `Request failed (${response.status}).`;
  }
  return `Request failed (${response.status}).`;
}

async function requestJson(url: string, signal: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { signal, headers: { accept: "application/json" } });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("The lookup service could not be reached.");
  }

  if (!response.ok) throw new Error(await readError(response));

  try {
    return await response.json();
  } catch {
    throw new Error("The server returned an unreadable response.");
  }
}

export async function searchDrugs(query: string, signal: AbortSignal): Promise<DrugSearchResponse> {
  const payload = await requestJson(`/api/drugs/search?q=${encodeURIComponent(query)}`, signal);
  if (!isSearchResponse(payload)) {
    throw new Error("The server returned an unexpected search response.");
  }
  return payload;
}

export async function fetchDrugLabel(rxcui: string, signal: AbortSignal): Promise<DrugLabel> {
  const payload = await requestJson(`/api/drugs/${encodeURIComponent(rxcui)}`, signal);
  if (!isDrugLabel(payload)) {
    throw new Error("The server returned an unexpected label response.");
  }
  return payload;
}
