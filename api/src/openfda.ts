import { isRecord } from "./guard.js";
import { truncateText } from "./text.js";
import type { ParsedLabelFields } from "./types.js";

function uniqueStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const results: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    results.push(trimmed);
  }
  return results;
}

function sectionText(record: Record<string, unknown>, keys: string[]): string | null {
  const chunks: string[] = [];

  for (const key of keys) {
    const parts = uniqueStrings(record[key]);
    if (parts.length > 0) chunks.push(parts.join("\n\n"));
  }

  if (chunks.length === 0) return null;
  const text = truncateText(chunks.join("\n\n"));
  return text || null;
}

export function parseOpenFdaLabel(payload: unknown): ParsedLabelFields | null {
  if (!isRecord(payload) || !Array.isArray(payload.results) || payload.results.length === 0) {
    return null;
  }

  const record = payload.results[0];
  if (!isRecord(record)) return null;

  const openfda = isRecord(record.openfda) ? record.openfda : {};
  const manufacturers = uniqueStrings(openfda.manufacturer_name);

  return {
    brandNames: uniqueStrings(openfda.brand_name),
    genericNames: uniqueStrings(openfda.generic_name),
    manufacturer: manufacturers.length > 0 ? truncateText(manufacturers.join("; "), 300) : null,
    indications: sectionText(record, ["indications_and_usage", "purpose"]),
    warnings: sectionText(record, ["boxed_warning", "warnings", "warnings_and_cautions"]),
    dosage: sectionText(record, ["dosage_and_administration"]),
  };
}

export function quoteSearchTerm(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
