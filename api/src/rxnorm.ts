import { isRecord } from "./guard.js";
import type { DrugSearchResult, RxNormConcept } from "./types.js";

export const MAX_SEARCH_RESULTS = 20;
const MAX_PER_TERM_TYPE = 8;

const TERM_TYPE_RANK: Record<string, number> = {
  IN: 0,
  PIN: 1,
  MIN: 2,
  BN: 3,
  SCD: 4,
  SBD: 5,
  SCDF: 6,
  SBDF: 7,
  SCDG: 8,
  SBDG: 9,
  GPCK: 10,
  BPCK: 11,
};

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseConcept(property: unknown, groupTermType?: string): DrugSearchResult | null {
  if (!isRecord(property)) return null;

  const rxcui = readString(property.rxcui);
  const name = readString(property.name);
  if (!rxcui || !name) return null;

  const suppress = readString(property.suppress) || "N";
  if (suppress !== "N") return null;

  const termType = readString(property.tty) || groupTermType || null;
  return { rxcui, name, termType };
}

export function normalizeDrugsResponse(payload: unknown): DrugSearchResult[] {
  if (!isRecord(payload) || !isRecord(payload.drugGroup)) return [];

  const groups = payload.drugGroup.conceptGroup;
  if (!Array.isArray(groups)) return [];

  const seen = new Set<string>();
  const collected: DrugSearchResult[] = [];

  for (const group of groups) {
    if (!isRecord(group) || !Array.isArray(group.conceptProperties)) continue;
    const groupTermType = readString(group.tty) || undefined;

    for (const property of group.conceptProperties) {
      const concept = parseConcept(property, groupTermType);
      if (!concept || seen.has(concept.rxcui)) continue;
      seen.add(concept.rxcui);
      collected.push(concept);
    }
  }

  return limitSearchResults(collected);
}

export function normalizeApproximateResponse(
  payload: unknown,
): Array<{ rxcui: string; name: string }> {
  if (!isRecord(payload) || !isRecord(payload.approximateGroup)) return [];

  const candidates = payload.approximateGroup.candidate;
  if (!Array.isArray(candidates)) return [];

  const seen = new Set<string>();
  const results: Array<{ rxcui: string; name: string }> = [];

  for (const candidate of candidates) {
    if (!isRecord(candidate)) continue;
    const rxcui = readString(candidate.rxcui);
    const name = readString(candidate.name);
    if (!rxcui || !name || seen.has(rxcui)) continue;
    seen.add(rxcui);
    results.push({ rxcui, name });
  }

  return results;
}

export function normalizeProperties(payload: unknown): (RxNormConcept & { suppress: string }) | null {
  if (!isRecord(payload) || !isRecord(payload.properties)) return null;

  const properties = payload.properties;
  const rxcui = readString(properties.rxcui);
  const name = readString(properties.name);
  if (!rxcui || !name) return null;

  return {
    rxcui,
    name,
    termType: readString(properties.tty) || null,
    suppress: readString(properties.suppress) || "N",
  };
}

export function firstIngredientName(payload: unknown): string | null {
  if (!isRecord(payload) || !isRecord(payload.relatedGroup)) return null;

  const groups = payload.relatedGroup.conceptGroup;
  if (!Array.isArray(groups)) return null;

  for (const group of groups) {
    if (!isRecord(group) || !Array.isArray(group.conceptProperties)) continue;
    for (const property of group.conceptProperties) {
      if (!isRecord(property)) continue;
      const name = readString(property.name);
      if (name) return name;
    }
  }

  return null;
}

function limitSearchResults(results: DrugSearchResult[]): DrugSearchResult[] {
  const buckets = new Map<string, DrugSearchResult[]>();

  for (const result of results) {
    const key = result.termType ?? "";
    const bucket = buckets.get(key);
    if (bucket) bucket.push(result);
    else buckets.set(key, [result]);
  }

  const keys = [...buckets.keys()].sort(
    (left, right) => (TERM_TYPE_RANK[left] ?? 50) - (TERM_TYPE_RANK[right] ?? 50),
  );

  const limited: DrugSearchResult[] = [];
  for (const key of keys) {
    const bucket = buckets.get(key) ?? [];
    for (const result of bucket.slice(0, MAX_PER_TERM_TYPE)) {
      if (limited.length >= MAX_SEARCH_RESULTS) return limited;
      limited.push(result);
    }
  }

  return limited;
}
