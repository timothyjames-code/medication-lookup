import { BadRequestError } from "./errors.js";
import { isRecord } from "./guard.js";

export const INTERACTION_MIN = 2;
export const INTERACTION_MAX = 8;

export interface InteractionMedicationInput {
  rxcui: string;
  name: string;
}

export function parseSearchQuery(value: unknown): string {
  if (typeof value !== "string") {
    throw new BadRequestError("Query parameter q is required.");
  }

  const query = value.trim();
  if (query.length < 2) {
    throw new BadRequestError("Enter at least 2 characters.");
  }
  if (query.length > 100) {
    throw new BadRequestError("Search text must be 100 characters or fewer.");
  }
  return query;
}

export function parseRxcui(value: string): string {
  if (!/^\d{1,10}$/.test(value)) {
    throw new BadRequestError("RxCUI must be a number.");
  }
  return value;
}

const LIST_NAME_MAX = 80;
const MEDICATION_NAME_MAX = 500;
const LIST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseListName(value: unknown): string {
  if (typeof value !== "string") {
    throw new BadRequestError("List name is required.");
  }

  const name = value.trim();
  if (!name) {
    throw new BadRequestError("List name is required.");
  }
  if (name.length > LIST_NAME_MAX) {
    throw new BadRequestError(`List name must be ${LIST_NAME_MAX} characters or fewer.`);
  }
  return name;
}

export function parseListId(value: string): string {
  const id = value.trim();
  if (!LIST_ID_PATTERN.test(id)) {
    throw new BadRequestError("List id must be a UUID.");
  }
  return id.toLowerCase();
}

export function parseMedicationRxcui(value: unknown): string {
  if (typeof value !== "string") {
    throw new BadRequestError("RxCUI is required.");
  }
  return parseRxcui(value.trim());
}

export function parseMedicationName(value: unknown): string {
  if (typeof value !== "string") {
    throw new BadRequestError("Medication name is required.");
  }

  const name = value.trim();
  if (!name) {
    throw new BadRequestError("Medication name is required.");
  }
  if (name.length > MEDICATION_NAME_MAX) {
    throw new BadRequestError(`Medication name must be ${MEDICATION_NAME_MAX} characters or fewer.`);
  }
  return name;
}

export function parseInteractionMedications(body: unknown): InteractionMedicationInput[] {
  if (!isRecord(body) || !Array.isArray(body.medications)) {
    throw new BadRequestError("Provide 2 to 8 medications.");
  }
  if (body.medications.length < INTERACTION_MIN) {
    throw new BadRequestError("Choose at least 2 medications.");
  }
  if (body.medications.length > INTERACTION_MAX) {
    throw new BadRequestError("Check at most 8 medications at a time.");
  }

  const medications = body.medications.map((item) => {
    if (!isRecord(item)) {
      throw new BadRequestError("Each medication needs an RxCUI and a name.");
    }
    return {
      rxcui: parseMedicationRxcui(item.rxcui),
      name: parseMedicationName(item.name),
    };
  });

  const seen = new Set<string>();
  for (const medication of medications) {
    if (seen.has(medication.rxcui)) {
      throw new BadRequestError("Each RxCUI can appear only once.");
    }
    seen.add(medication.rxcui);
  }
  return medications;
}
