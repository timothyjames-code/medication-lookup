const TERM_TYPE_LABELS: Record<string, string> = {
  IN: "Ingredient",
  PIN: "Precise Ingredient",
  MIN: "Multiple Ingredients",
  BN: "Brand Name",
  SCD: "Semantic Clinical Drug",
  SBD: "Semantic Branded Drug",
  SCDC: "Semantic Clinical Drug Component",
  SBDC: "Semantic Branded Drug Component",
  SCDF: "Semantic Clinical Drug Form",
  SBDF: "Semantic Branded Drug Form",
  SCDG: "Semantic Clinical Drug Group",
  SBDG: "Semantic Branded Drug Group",
  DF: "Dose Form",
  DFG: "Dose Form Group",
  GPCK: "Generic Pack",
  BPCK: "Brand Name Pack",
};

export function termTypeLabel(termType: string | null): string {
  if (!termType) return "Term type unavailable";
  const label = TERM_TYPE_LABELS[termType];
  return label ? `${label} (${termType})` : `Term type ${termType}`;
}
