import type {
  DrugLabel,
  DrugSearchResponse,
  DrugSearchResult,
  InteractionReport,
  ListMedication,
  MedicationList,
  MedicationListSummary,
} from "./types";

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

async function requestJson(
  url: string,
  signal: AbortSignal,
  init?: { method?: string; body?: unknown },
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      signal,
      method: init?.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(init?.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("The lookup service could not be reached.");
  }

  if (response.status === 204) return null;
  if (!response.ok) throw new Error(await readError(response));

  try {
    return await response.json();
  } catch {
    throw new Error("The server returned an unreadable response.");
  }
}

function isListSummary(value: unknown): value is MedicationListSummary {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    typeof value.medicationCount === "number"
  );
}

function isListMedication(value: unknown): value is ListMedication {
  return (
    isRecord(value) &&
    typeof value.rxcui === "string" &&
    typeof value.name === "string" &&
    typeof value.addedAt === "string"
  );
}

function isListCollection(value: unknown): value is { lists: MedicationListSummary[] } {
  return isRecord(value) && Array.isArray(value.lists) && value.lists.every(isListSummary);
}

function isMedicationList(value: unknown): value is MedicationList {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    Array.isArray(value.medications) &&
    value.medications.every(isListMedication)
  );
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

export async function fetchLists(signal: AbortSignal): Promise<MedicationListSummary[]> {
  const payload = await requestJson("/api/lists", signal);
  if (!isListCollection(payload)) {
    throw new Error("The server returned an unexpected list response.");
  }
  return payload.lists;
}

export async function fetchList(id: string, signal: AbortSignal): Promise<MedicationList> {
  const payload = await requestJson(`/api/lists/${encodeURIComponent(id)}`, signal);
  if (!isMedicationList(payload)) {
    throw new Error("The server returned an unexpected list response.");
  }
  return payload;
}

export async function createList(name: string, signal: AbortSignal): Promise<MedicationListSummary> {
  const payload = await requestJson("/api/lists", signal, { method: "POST", body: { name } });
  if (!isListSummary(payload)) {
    throw new Error("The server returned an unexpected list response.");
  }
  return payload;
}

export async function deleteList(id: string, signal: AbortSignal): Promise<void> {
  await requestJson(`/api/lists/${encodeURIComponent(id)}`, signal, { method: "DELETE" });
}

export async function addListMedication(
  listId: string,
  medication: { rxcui: string; name: string },
  signal: AbortSignal,
): Promise<ListMedication> {
  const payload = await requestJson(`/api/lists/${encodeURIComponent(listId)}/medications`, signal, {
    method: "POST",
    body: medication,
  });
  if (!isListMedication(payload)) {
    throw new Error("The server returned an unexpected list response.");
  }
  return payload;
}

function isInteractionMention(value: unknown): value is InteractionReport["medications"][number]["mentions"][number] {
  return (
    isRecord(value) &&
    typeof value.rxcui === "string" &&
    typeof value.name === "string" &&
    typeof value.matchedTerm === "string"
  );
}

function isInteractionMedication(value: unknown): value is InteractionReport["medications"][number] {
  return (
    isRecord(value) &&
    typeof value.rxcui === "string" &&
    typeof value.name === "string" &&
    isNullableString(value.rxnormName) &&
    isNullableString(value.ingredientName) &&
    typeof value.rxcuiFound === "boolean" &&
    typeof value.labelFound === "boolean" &&
    (value.labelMatch === "rxcui" || value.labelMatch === "generic-name" || value.labelMatch === null) &&
    isNullableString(value.interactionText) &&
    typeof value.interactionTextTruncated === "boolean" &&
    Array.isArray(value.mentions) &&
    value.mentions.every(isInteractionMention)
  );
}

function isInteractionReport(value: unknown): value is InteractionReport {
  return (
    isRecord(value) &&
    value.source === "openfda-drug-interactions" &&
    typeof value.sourceName === "string" &&
    typeof value.sourceUrl === "string" &&
    typeof value.note === "string" &&
    Array.isArray(value.medications) &&
    value.medications.every(isInteractionMedication)
  );
}

export async function checkInteractions(
  medications: { rxcui: string; name: string }[],
  signal: AbortSignal,
): Promise<InteractionReport> {
  const payload = await requestJson("/api/interactions", signal, {
    method: "POST",
    body: { medications },
  });
  if (!isInteractionReport(payload)) {
    throw new Error("The server returned an unexpected interaction response.");
  }
  return payload;
}

export async function removeListMedication(listId: string, rxcui: string, signal: AbortSignal): Promise<void> {
  await requestJson(
    `/api/lists/${encodeURIComponent(listId)}/medications/${encodeURIComponent(rxcui)}`,
    signal,
    { method: "DELETE" },
  );
}
