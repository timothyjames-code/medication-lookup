export interface DrugSearchResult {
  rxcui: string;
  name: string;
  termType: string | null;
}

export type LabelMatch = "rxcui" | "generic-name";

export interface DrugLabel {
  rxcui: string;
  name: string;
  termType: string | null;
  brandNames: string[];
  genericNames: string[];
  manufacturer: string | null;
  indications: string | null;
  warnings: string | null;
  dosage: string | null;
  labelFound: boolean;
  labelMatch: LabelMatch | null;
}

export interface RxNormConcept {
  rxcui: string;
  name: string;
  termType: string | null;
}

export interface MedicationListSummary {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  medicationCount: number;
}

export interface ListMedication {
  rxcui: string;
  name: string;
  addedAt: string;
}

export interface MedicationList {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  medications: ListMedication[];
}

export interface InteractionMention {
  rxcui: string;
  name: string;
  matchedTerm: string;
}

export interface InteractionMedication {
  rxcui: string;
  name: string;
  rxnormName: string | null;
  ingredientName: string | null;
  rxcuiFound: boolean;
  labelFound: boolean;
  labelMatch: LabelMatch | null;
  interactionText: string | null;
  interactionTextTruncated: boolean;
  mentions: InteractionMention[];
}

export interface InteractionReport {
  source: "openfda-drug-interactions";
  sourceName: string;
  sourceUrl: string;
  note: string;
  medications: InteractionMedication[];
}

export interface ParsedLabelFields {
  brandNames: string[];
  genericNames: string[];
  manufacturer: string | null;
  indications: string | null;
  warnings: string | null;
  dosage: string | null;
}
