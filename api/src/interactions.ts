import { lookupIngredientName } from "./drugs.js";
import { fetchJson, resolveFetch, type FetchLike } from "./http.js";
import { isRecord } from "./guard.js";
import { quoteSearchTerm } from "./openfda.js";
import { normalizeProperties } from "./rxnorm.js";
import { LABEL_TEXT_LIMIT, cleanLabelText, truncateText } from "./text.js";
import type { InteractionMedication, InteractionMention, InteractionReport, LabelMatch } from "./types.js";
import type { InteractionMedicationInput } from "./validate.js";

const RXNAV_BASE = "https://rxnav.nlm.nih.gov/REST";
const OPENFDA_LABEL = "https://api.fda.gov/drug/label.json";

export const INTERACTION_SOURCE_NAME = "openFDA drug label, drug_interactions section";
export const INTERACTION_SOURCE_URL = "https://open.fda.gov/apis/drug/label/";
export const INTERACTION_NOTE =
  "This is text from one openFDA drug label per medication. It can be shortened, out of date, or from a different product when the label was matched on the generic name. No interaction text found does not mean the medicines are safe together.";

const MIN_TERM_LENGTH = 4;
const SALT_WORDS = new Set([
  "sodium",
  "calcium",
  "potassium",
  "chloride",
  "sulfate",
  "sulphate",
  "hydrochloride",
  "phosphate",
  "acetate",
  "citrate",
  "mesylate",
  "maleate",
  "succinate",
  "tartrate",
  "magnesium",
  "hydrate",
  "dihydrate",
]);

interface ResolvedMedication extends InteractionMedicationInput {
  rxnormName: string | null;
  ingredientName: string | null;
  rxcuiFound: boolean;
  labelFound: boolean;
  labelMatch: LabelMatch | null;
  interactionText: string | null;
  interactionTextTruncated: boolean;
}

interface LabelInteraction {
  foundRecord: boolean;
  text: string | null;
  truncated: boolean;
}

export function mentionTerms(name: string, ingredientName: string | null): string[] {
  const terms: string[] = [];
  const ingredient = ingredientName?.trim() ?? "";
  if (ingredient.length >= MIN_TERM_LENGTH) terms.push(ingredient);

  const firstWord = ingredient.split(/\s+/)[0] ?? "";
  if (
    firstWord.length >= 5 &&
    firstWord.toLowerCase() !== ingredient.toLowerCase() &&
    !SALT_WORDS.has(firstWord.toLowerCase())
  ) {
    terms.push(firstWord);
  }

  const brand = name.match(/\[([^\]]+)\]/)?.[1]?.trim() ?? "";
  if (brand.length >= MIN_TERM_LENGTH) terms.push(brand);

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const term of terms.sort((left, right) => right.length - left.length)) {
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(term);
  }
  return unique;
}

export function findMentions(
  text: string,
  others: { rxcui: string; name: string; ingredientName: string | null }[],
): InteractionMention[] {
  const mentions: InteractionMention[] = [];
  for (const other of others) {
    for (const term of mentionTerms(other.name, other.ingredientName)) {
      if (!containsTerm(text, term)) continue;
      mentions.push({ rxcui: other.rxcui, name: other.name, matchedTerm: term });
      break;
    }
  }
  return mentions;
}

function containsTerm(text: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, "i").test(text);
}

function limitInteractionText(value: string): { text: string; truncated: boolean } {
  const cleaned = cleanLabelText(value);
  if (!cleaned) return { text: "", truncated: false };
  const text = truncateText(cleaned);
  return { text, truncated: cleaned.length > LABEL_TEXT_LIMIT };
}

function readLabelInteraction(payload: unknown): LabelInteraction {
  if (!isRecord(payload) || !Array.isArray(payload.results) || payload.results.length === 0) {
    return { foundRecord: false, text: null, truncated: false };
  }
  const record = payload.results[0];
  if (!isRecord(record)) return { foundRecord: false, text: null, truncated: false };

  const parts = Array.isArray(record.drug_interactions)
    ? record.drug_interactions.filter((part): part is string => typeof part === "string")
    : [];
  const joined = parts.join("\n\n").trim();
  if (!joined) return { foundRecord: true, text: null, truncated: false };
  const limited = limitInteractionText(joined);
  if (!limited.text) return { foundRecord: true, text: null, truncated: false };
  return { foundRecord: true, text: limited.text, truncated: limited.truncated };
}

async function fetchLabelInteraction(fetchImpl: FetchLike, search: string): Promise<LabelInteraction | null> {
  const url = `${OPENFDA_LABEL}?search=${encodeURIComponent(search)}&limit=1`;
  const payload = await fetchJson(fetchImpl, url, "openFDA", { notFoundAsNull: true });
  if (payload === null) return null;
  return readLabelInteraction(payload);
}

async function resolveMedication(
  medication: InteractionMedicationInput,
  fetchImpl: FetchLike,
): Promise<ResolvedMedication> {
  const propertiesPayload = await fetchJson(
    fetchImpl,
    `${RXNAV_BASE}/rxcui/${encodeURIComponent(medication.rxcui)}/properties.json`,
    "RxNav",
    { notFoundAsNull: true },
  );
  const properties = propertiesPayload ? normalizeProperties(propertiesPayload) : null;
  if (!properties) {
    return {
      ...medication,
      rxnormName: null,
      ingredientName: null,
      rxcuiFound: false,
      labelFound: false,
      labelMatch: null,
      interactionText: null,
      interactionTextTruncated: false,
    };
  }

  const concept = {
    rxcui: properties.rxcui,
    name: properties.name,
    termType: properties.termType,
  };
  const byRxcui = await fetchLabelInteraction(fetchImpl, `openfda.rxcui:${medication.rxcui}`);
  if (byRxcui?.text) {
    return {
      ...medication,
      rxnormName: concept.name,
      ingredientName: await lookupIngredientName(medication.rxcui, concept, fetchImpl),
      rxcuiFound: true,
      labelFound: true,
      labelMatch: "rxcui",
      interactionText: byRxcui.text,
      interactionTextTruncated: byRxcui.truncated,
    };
  }

  const ingredientName = await lookupIngredientName(medication.rxcui, concept, fetchImpl);
  const byGeneric = ingredientName
    ? await fetchLabelInteraction(fetchImpl, `openfda.generic_name:${quoteSearchTerm(ingredientName)}`)
    : null;

  if (byGeneric?.text) {
    return {
      ...medication,
      rxnormName: concept.name,
      ingredientName,
      rxcuiFound: true,
      labelFound: true,
      labelMatch: "generic-name",
      interactionText: byGeneric.text,
      interactionTextTruncated: byGeneric.truncated,
    };
  }

  const labelFound = Boolean(byRxcui?.foundRecord || byGeneric?.foundRecord);
  return {
    ...medication,
    rxnormName: concept.name,
    ingredientName,
    rxcuiFound: true,
    labelFound,
    labelMatch: byRxcui?.foundRecord ? "rxcui" : byGeneric?.foundRecord ? "generic-name" : null,
    interactionText: null,
    interactionTextTruncated: false,
  };
}

export async function checkInteractions(
  medications: InteractionMedicationInput[],
  fetchImpl?: FetchLike,
): Promise<InteractionReport> {
  const fetchJsonFrom = resolveFetch(fetchImpl);
  const resolved = await Promise.all(medications.map((medication) => resolveMedication(medication, fetchJsonFrom)));
  const reported: InteractionMedication[] = resolved.map((medication) => {
    const others = resolved.filter((other) => other.rxcui !== medication.rxcui);
    return {
      rxcui: medication.rxcui,
      name: medication.name,
      rxnormName: medication.rxnormName,
      ingredientName: medication.ingredientName,
      rxcuiFound: medication.rxcuiFound,
      labelFound: medication.labelFound,
      labelMatch: medication.labelMatch,
      interactionText: medication.interactionText,
      interactionTextTruncated: medication.interactionTextTruncated,
      mentions: medication.interactionText
        ? findMentions(medication.interactionText, others)
        : [],
    };
  });

  return {
    source: "openfda-drug-interactions",
    sourceName: INTERACTION_SOURCE_NAME,
    sourceUrl: INTERACTION_SOURCE_URL,
    note: INTERACTION_NOTE,
    medications: reported,
  };
}
