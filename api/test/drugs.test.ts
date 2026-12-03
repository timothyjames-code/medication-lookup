import { describe, expect, it } from "vitest";
import { getDrugLabel, searchDrugs } from "../src/drugs.js";
import { NotFoundError, UpstreamError } from "../src/errors.js";
import type { FetchLike } from "../src/http.js";
import { parseOpenFdaLabel } from "../src/openfda.js";
import { normalizeApproximateResponse, normalizeDrugsResponse } from "../src/rxnorm.js";
import { LABEL_TEXT_LIMIT } from "../src/text.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function mockFetch(
  handler: (url: string) => { status?: number; body: unknown } | undefined,
): { fetchImpl: FetchLike; calls: string[] } {
  const calls: string[] = [];
  const fetchImpl: FetchLike = async (url) => {
    calls.push(url);
    const match = handler(url);
    if (!match) return jsonResponse({ error: "unmocked", url }, 500);
    return jsonResponse(match.body, match.status ?? 200);
  };
  return { fetchImpl, calls };
}

const lipitorDrugs = {
  drugGroup: {
    name: null,
    conceptGroup: [
      { tty: "BPCK" },
      {
        tty: "SBD",
        conceptProperties: [
          {
            rxcui: "617314",
            name: "atorvastatin 10 MG Oral Tablet [Lipitor]",
            tty: "SBD",
            suppress: "N",
          },
          {
            rxcui: "617318",
            name: "atorvastatin 20 MG Oral Tablet [Lipitor]",
            tty: "SBD",
            suppress: "N",
          },
          {
            rxcui: "000000",
            name: "old lipitor concept",
            tty: "SBD",
            suppress: "O",
          },
          {
            rxcui: "617314",
            name: "duplicate row",
            tty: "SBD",
            suppress: "N",
          },
        ],
      },
    ],
  },
};

describe("RxNorm normalization", () => {
  it("reads drugs.json concepts and drops empty groups, duplicates, and suppressed rows", () => {
    expect(normalizeDrugsResponse(lipitorDrugs)).toEqual([
      {
        rxcui: "617314",
        name: "atorvastatin 10 MG Oral Tablet [Lipitor]",
        termType: "SBD",
      },
      {
        rxcui: "617318",
        name: "atorvastatin 20 MG Oral Tablet [Lipitor]",
        termType: "SBD",
      },
    ]);
  });

  it("keeps at most eight rows of one term type so other types still appear", () => {
    const conceptProperties = [
      ...Array.from({ length: 9 }, (_, index) => ({
        rxcui: String(100 + index),
        name: `lisinopril strength ${index}`,
        tty: "SCD",
        suppress: "N",
      })),
      {
        rxcui: "29046",
        name: "lisinopril",
        tty: "IN",
        suppress: "N",
      },
      {
        rxcui: "202433",
        name: "Zestril",
        tty: "BN",
        suppress: "N",
      },
    ];

    const normalized = normalizeDrugsResponse({
      drugGroup: { conceptGroup: [{ tty: "SCD", conceptProperties }] },
    });

    expect(normalized.map((result) => result.termType)).toEqual([
      "IN",
      "BN",
      "SCD",
      "SCD",
      "SCD",
      "SCD",
      "SCD",
      "SCD",
      "SCD",
      "SCD",
    ]);
    expect(normalized.some((result) => result.name === "lisinopril strength 8")).toBe(false);
  });

  it("returns an empty list for a miss and ignores approximate candidates with no name", () => {
    expect(normalizeDrugsResponse({ drugGroup: { name: null } })).toEqual([]);
    expect(
      normalizeApproximateResponse({
        approximateGroup: {
          candidate: [
            { rxcui: "153165", score: "9", source: "MMSL" },
            { rxcui: "153165", name: "Lipitor", source: "RXNORM" },
            { rxcui: "153165", name: "Lipitor duplicate", source: "RXNORM" },
            { rxcui: "", name: "missing id" },
          ],
        },
      }),
    ).toEqual([{ rxcui: "153165", name: "Lipitor" }]);
  });
});

describe("openFDA label parsing", () => {
  it("maps label fields and uses warnings_and_cautions when warnings is absent", () => {
    const parsed = parseOpenFdaLabel({
      results: [
        {
          openfda: {
            brand_name: ["Lipitor", "Lipitor", " "],
            generic_name: ["ATORVASTATIN CALCIUM"],
            manufacturer_name: ["Viatris Specialty LLC"],
          },
          indications_and_usage: ["To reduce the risk of myocardial infarction."],
          warnings_and_cautions: ["Liver enzyme abnormalities have been reported."],
          dosage_and_administration: ["Take once daily."],
        },
      ],
    });

    expect(parsed).toEqual({
      brandNames: ["Lipitor"],
      genericNames: ["ATORVASTATIN CALCIUM"],
      manufacturer: "Viatris Specialty LLC",
      indications: "To reduce the risk of myocardial infarction.",
      warnings: "Liver enzyme abnormalities have been reported.",
      dosage: "Take once daily.",
    });
  });

  it("fills missing sections with null and falls back from indications to purpose", () => {
    const longWarning = `${"warning ".repeat(400)}END`;
    const parsed = parseOpenFdaLabel({
      results: [
        {
          openfda: {},
          purpose: ["Pain reliever"],
          boxed_warning: ["BOXED"],
          warnings: [longWarning],
        },
      ],
    });

    expect(parsed?.brandNames).toEqual([]);
    expect(parsed?.genericNames).toEqual([]);
    expect(parsed?.manufacturer).toBeNull();
    expect(parsed?.indications).toBe("Pain reliever");
    expect(parsed?.dosage).toBeNull();
    expect(parsed?.warnings?.startsWith("BOXED")).toBe(true);
    expect(parsed?.warnings?.endsWith("…")).toBe(true);
    expect(parsed?.warnings?.includes("END")).toBe(false);
    expect((parsed?.warnings ?? "").length).toBeLessThanOrEqual(LABEL_TEXT_LIMIT + 1);
  });

  it("returns null when openFDA has no result records", () => {
    expect(parseOpenFdaLabel({ error: { code: "NOT_FOUND" } })).toBeNull();
    expect(parseOpenFdaLabel({ results: [] })).toBeNull();
  });
});

describe("searchDrugs", () => {
  it("uses drugs.json when it has concepts and does not call approximateTerm", async () => {
    const { fetchImpl, calls } = mockFetch((url) => {
      if (url.includes("/drugs.json")) return { body: lipitorDrugs };
      return undefined;
    });

    const results = await searchDrugs("lipitor", fetchImpl);

    expect(results).toHaveLength(2);
    expect(results[0]?.rxcui).toBe("617314");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("/drugs.json?name=lipitor");
  });

  it("falls back to approximateTerm and fills term type from properties", async () => {
    const { fetchImpl, calls } = mockFetch((url) => {
      if (url.includes("/drugs.json")) return { body: { drugGroup: { name: null } } };
      if (url.includes("/approximateTerm.json")) {
        return {
          body: {
            approximateGroup: {
              candidate: [
                { rxcui: "153165", source: "MMSL" },
                { rxcui: "153165", name: "Lipitor", source: "RXNORM" },
              ],
            },
          },
        };
      }
      if (url.includes("/rxcui/153165/properties.json")) {
        return {
          body: {
            properties: { rxcui: "153165", name: "Lipitor", tty: "BN", suppress: "N" },
          },
        };
      }
      return undefined;
    });

    await expect(searchDrugs("lipitorr", fetchImpl)).resolves.toEqual([
      { rxcui: "153165", name: "Lipitor", termType: "BN" },
    ]);
    expect(calls.some((url) => url.includes("approximateTerm.json?term=lipitorr"))).toBe(true);
    expect(calls.filter((url) => url.includes("/properties.json"))).toHaveLength(1);
  });

  it("keeps an approximate name when properties are missing", async () => {
    const { fetchImpl } = mockFetch((url) => {
      if (url.includes("/drugs.json")) return { body: { drugGroup: { name: null } } };
      if (url.includes("/approximateTerm.json")) {
        return { body: { approximateGroup: { candidate: [{ rxcui: "42", name: "Example" }] } } };
      }
      if (url.includes("/properties.json")) return { body: {} };
      return undefined;
    });

    await expect(searchDrugs("example", fetchImpl)).resolves.toEqual([
      { rxcui: "42", name: "Example", termType: null },
    ]);
  });

  it("reports an RxNav failure instead of an empty result list", async () => {
    const { fetchImpl } = mockFetch(() => ({ status: 503, body: { error: "down" } }));
    await expect(searchDrugs("lipitor", fetchImpl)).rejects.toBeInstanceOf(UpstreamError);
  });
});

describe("getDrugLabel", () => {
  const lipitorProperties = {
    properties: {
      rxcui: "153165",
      name: "Lipitor",
      tty: "BN",
      suppress: "N",
    },
  };

  const labelRecord = {
    results: [
      {
        openfda: {
          brand_name: ["Lipitor"],
          generic_name: ["ATORVASTATIN CALCIUM"],
          manufacturer_name: ["Viatris Specialty LLC"],
          rxcui: ["617314"],
        },
        indications_and_usage: ["Indicated to reduce risk."],
        warnings_and_cautions: ["Watch liver enzymes."],
        dosage_and_administration: ["10 mg once daily."],
      },
    ],
  };

  it("returns a label matched on RxCUI", async () => {
    const { fetchImpl, calls } = mockFetch((url) => {
      if (url.includes("/properties.json")) return { body: lipitorProperties };
      if (url.includes("openfda.rxcui")) return { body: labelRecord };
      return undefined;
    });

    const label = await getDrugLabel("617314", fetchImpl);

    expect(label.labelFound).toBe(true);
    expect(label.labelMatch).toBe("rxcui");
    expect(label.name).toBe("Lipitor");
    expect(label.brandNames).toEqual(["Lipitor"]);
    expect(label.genericNames).toEqual(["ATORVASTATIN CALCIUM"]);
    expect(label.manufacturer).toBe("Viatris Specialty LLC");
    expect(label.indications).toBe("Indicated to reduce risk.");
    expect(label.warnings).toBe("Watch liver enzymes.");
    expect(label.dosage).toBe("10 mg once daily.");
    expect(calls.some((url) => url.includes("related.json"))).toBe(false);
  });

  it("falls back to a generic-name search when the RxCUI is not in openFDA", async () => {
    const { fetchImpl, calls } = mockFetch((url) => {
      if (url.includes("/properties.json")) return { body: lipitorProperties };
      if (url.includes("openfda.rxcui")) return { status: 404, body: { error: { code: "NOT_FOUND" } } };
      if (url.includes("/related.json")) {
        return {
          body: {
            relatedGroup: {
              conceptGroup: [{ tty: "IN", conceptProperties: [{ rxcui: "83367", name: "atorvastatin" }] }],
            },
          },
        };
      }
      if (url.includes("openfda.generic_name")) return { body: labelRecord };
      return undefined;
    });

    const label = await getDrugLabel("153165", fetchImpl);

    expect(label.labelFound).toBe(true);
    expect(label.labelMatch).toBe("generic-name");
    expect(label.indications).toBe("Indicated to reduce risk.");
    const genericCall = calls.find((url) => url.includes("api.fda.gov"));
    expect(genericCall).toBeDefined();
    const genericUrl = calls.find((url) => url.includes("generic_name")) ?? "";
    expect(decodeURIComponent(genericUrl)).toContain('openfda.generic_name:"atorvastatin"');
  });

  it("returns an empty label when both openFDA lookups miss", async () => {
    const { fetchImpl } = mockFetch((url) => {
      if (url.includes("/properties.json")) {
        return { body: { properties: { rxcui: "83367", name: "atorvastatin", tty: "IN", suppress: "N" } } };
      }
      if (url.includes("api.fda.gov")) return { status: 404, body: { error: { code: "NOT_FOUND" } } };
      return undefined;
    });

    const label = await getDrugLabel("83367", fetchImpl);

    expect(label).toMatchObject({
      rxcui: "83367",
      name: "atorvastatin",
      termType: "IN",
      brandNames: [],
      genericNames: [],
      manufacturer: null,
      indications: null,
      warnings: null,
      dosage: null,
      labelFound: false,
      labelMatch: null,
    });
  });

  it("does not treat an openFDA error as a missing label", async () => {
    const { fetchImpl, calls } = mockFetch((url) => {
      if (url.includes("/properties.json")) return { body: lipitorProperties };
      if (url.includes("api.fda.gov")) return { status: 500, body: { error: { code: "SERVER" } } };
      return undefined;
    });

    await expect(getDrugLabel("153165", fetchImpl)).rejects.toBeInstanceOf(UpstreamError);
    expect(calls.some((url) => url.includes("related.json"))).toBe(false);
  });

  it("returns not found when RxNorm has no concept for the RxCUI", async () => {
    const { fetchImpl } = mockFetch((url) => {
      if (url.includes("/properties.json")) return { body: {} };
      return undefined;
    });

    await expect(getDrugLabel("999999999", fetchImpl)).rejects.toBeInstanceOf(NotFoundError);
  });
});
