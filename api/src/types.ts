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

export interface ParsedLabelFields {
  brandNames: string[];
  genericNames: string[];
  manufacturer: string | null;
  indications: string | null;
  warnings: string | null;
  dosage: string | null;
}
