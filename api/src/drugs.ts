import { NotFoundError } from "./errors.js";
import { fetchJson, resolveFetch, type FetchLike } from "./http.js";
import { parseOpenFdaLabel, quoteSearchTerm } from "./openfda.js";
import {
  firstIngredientName,
  normalizeApproximateResponse,
  normalizeDrugsResponse,
  normalizeProperties,
} from "./rxnorm.js";
import type { DrugLabel, DrugSearchResult, RxNormConcept } from "./types.js";

const RXNAV_BASE = "https://rxnav.nlm.nih.gov/REST";
const OPENFDA_LABEL = "https://api.fda.gov/drug/label.json";
const APPROXIMATE_LIMIT = 8;

function emptyLabel(concept: RxNormConcept): DrugLabel {
  return {
    rxcui: concept.rxcui,
    name: concept.name,
    termType: concept.termType,
    brandNames: [],
    genericNames: [],
    manufacturer: null,
    indications: null,
    warnings: null,
    dosage: null,
    labelFound: false,
    labelMatch: null,
  };
}

function withLabel(
  concept: RxNormConcept,
  fields: NonNullable<ReturnType<typeof parseOpenFdaLabel>>,
  labelMatch: DrugLabel["labelMatch"],
): DrugLabel {
  return {
    rxcui: concept.rxcui,
    name: concept.name,
    termType: concept.termType,
    ...fields,
    labelFound: true,
    labelMatch,
  };
}

export async function searchDrugs(query: string, fetchImpl?: FetchLike): Promise<DrugSearchResult[]> {
  const fetchJsonFrom = resolveFetch(fetchImpl);
  const drugsUrl = `${RXNAV_BASE}/drugs.json?name=${encodeURIComponent(query)}`;
  const drugsPayload = await fetchJson(fetchJsonFrom, drugsUrl, "RxNav");
  const fromDrugs = normalizeDrugsResponse(drugsPayload);
  if (fromDrugs.length > 0) return fromDrugs;

  const approximateUrl = `${RXNAV_BASE}/approximateTerm.json?term=${encodeURIComponent(query)}&maxEntries=${APPROXIMATE_LIMIT}`;
  const approximatePayload = await fetchJson(fetchJsonFrom, approximateUrl, "RxNav");
  const candidates = normalizeApproximateResponse(approximatePayload).slice(0, APPROXIMATE_LIMIT);

  const enriched = await Promise.all(
    candidates.map(async (candidate) => {
      try {
        const payload = await fetchJson(
          fetchJsonFrom,
          `${RXNAV_BASE}/rxcui/${encodeURIComponent(candidate.rxcui)}/properties.json`,
          "RxNav",
        );
        const properties = normalizeProperties(payload);
        if (!properties) {
          return { rxcui: candidate.rxcui, name: candidate.name, termType: null };
        }
        if (properties.suppress !== "N") return null;
        return {
          rxcui: properties.rxcui,
          name: properties.name,
          termType: properties.termType,
        };
      } catch (error) {
        console.error("RxNorm property lookup failed", error);
        return { rxcui: candidate.rxcui, name: candidate.name, termType: null };
      }
    }),
  );

  return enriched.filter((result): result is DrugSearchResult => result !== null);
}

async function fetchOpenFda(fetchImpl: FetchLike, search: string): Promise<ReturnType<typeof parseOpenFdaLabel>> {
  const url = `${OPENFDA_LABEL}?search=${encodeURIComponent(search)}&limit=1`;
  const payload = await fetchJson(fetchImpl, url, "openFDA", { notFoundAsNull: true });
  if (payload === null) return null;
  return parseOpenFdaLabel(payload);
}

export async function lookupIngredientName(
  rxcui: string,
  concept: RxNormConcept,
  fetchImpl: FetchLike,
): Promise<string | null> {
  return genericNameForConcept(rxcui, concept, fetchImpl);
}

async function genericNameForConcept(
  rxcui: string,
  concept: RxNormConcept,
  fetchImpl: FetchLike,
): Promise<string | null> {
  if (concept.termType === "IN" || concept.termType === "PIN" || concept.termType === "MIN") {
    return concept.name;
  }

  try {
    const payload = await fetchJson(
      fetchImpl,
      `${RXNAV_BASE}/rxcui/${encodeURIComponent(rxcui)}/related.json?tty=IN`,
      "RxNav",
    );
    return firstIngredientName(payload);
  } catch (error) {
    console.error("RxNorm ingredient lookup failed", error);
    return null;
  }
}

export async function getDrugLabel(rxcui: string, fetchImpl?: FetchLike): Promise<DrugLabel> {
  const fetchJsonFrom = resolveFetch(fetchImpl);
  const propertiesPayload = await fetchJson(
    fetchJsonFrom,
    `${RXNAV_BASE}/rxcui/${encodeURIComponent(rxcui)}/properties.json`,
    "RxNav",
  );
  const properties = normalizeProperties(propertiesPayload);
  if (!properties) {
    throw new NotFoundError("No RxNorm concept found for that RxCUI.");
  }

  const concept: RxNormConcept = {
    rxcui: properties.rxcui,
    name: properties.name,
    termType: properties.termType,
  };

  const byRxcui = await fetchOpenFda(fetchJsonFrom, `openfda.rxcui:${rxcui}`);
  if (byRxcui) return withLabel(concept, byRxcui, "rxcui");

  const genericName = await genericNameForConcept(rxcui, concept, fetchJsonFrom);
  if (genericName) {
    const byGeneric = await fetchOpenFda(
      fetchJsonFrom,
      `openfda.generic_name:${quoteSearchTerm(genericName)}`,
    );
    if (byGeneric) return withLabel(concept, byGeneric, "generic-name");
  }

  return emptyLabel(concept);
}
