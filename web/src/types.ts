export interface DrugSearchResult {
  rxcui: string;
  name: string;
  termType: string | null;
}

export interface DrugSearchResponse {
  query: string;
  results: DrugSearchResult[];
}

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
  labelMatch: "rxcui" | "generic-name" | null;
}
