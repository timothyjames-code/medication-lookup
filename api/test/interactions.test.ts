import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { FetchLike } from "../src/http.js";
import { findMentions, mentionTerms } from "../src/interactions.js";
import { LABEL_TEXT_LIMIT } from "../src/text.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function properties(rxcui: string, name: string, tty: string) {
  return { properties: { rxcui, name, tty, suppress: "N" } };
}

function label(text: string | null) {
  const record: Record<string, unknown> = { openfda: { generic_name: ["EXAMPLE"] } };
  if (text !== null) record.drug_interactions = [text];
  return { results: [record] };
}

async function withApp(
  fetchImpl: FetchLike,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server: Server = createServer(createApp(fetchImpl));
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

async function postInteractions(baseUrl: string, medications: unknown): Promise<Response> {
  return fetch(`${baseUrl}/api/interactions`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ medications }),
  });
}

describe("mention terms", () => {
  it("uses the ingredient, its first word, and a bracketed brand, and skips salt words", () => {
    expect(mentionTerms("warfarin sodium 5 MG Oral Tablet", "warfarin sodium")).toEqual([
      "warfarin sodium",
      "warfarin",
    ]);
    expect(mentionTerms("sodium chloride", "sodium chloride")).toEqual(["sodium chloride"]);
    expect(mentionTerms("atorvastatin 10 MG Oral Tablet [Lipitor]", "atorvastatin")).toEqual([
      "atorvastatin",
      "Lipitor",
    ]);
  });

  it("matches a whole term and does not treat a salt fragment as a mention", () => {
    expect(
      findMentions("Avoid aspirin and other salicylates.", [
        { rxcui: "1191", name: "aspirin", ingredientName: "aspirin" },
      ]),
    ).toEqual([{ rxcui: "1191", name: "aspirin", matchedTerm: "aspirin" }]);
    expect(
      findMentions("Do not take with sodium.", [
        { rxcui: "1", name: "sodium chloride", ingredientName: "sodium chloride" },
      ]),
    ).toEqual([]);
  });
});

describe("interaction routes", () => {
  it("rejects a list that is too short, too long, duplicated, or invalid", async () => {
    const calls: string[] = [];
    const fetchImpl: FetchLike = async (url) => {
      calls.push(url);
      return jsonResponse({});
    };

    await withApp(fetchImpl, async (baseUrl) => {
      const missing = await fetch(`${baseUrl}/api/interactions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const one = await postInteractions(baseUrl, [{ rxcui: "11289", name: "warfarin" }]);
      const nine = await postInteractions(
        baseUrl,
        Array.from({ length: 9 }, (_item, index) => ({ rxcui: String(index + 1), name: `Drug ${index}` })),
      );
      const duplicate = await postInteractions(baseUrl, [
        { rxcui: "11289", name: "warfarin" },
        { rxcui: "11289", name: "warfarin again" },
      ]);
      const badRxcui = await postInteractions(baseUrl, [
        { rxcui: "11289", name: "warfarin" },
        { rxcui: "nope", name: "aspirin" },
      ]);
      const malformed = await fetch(`${baseUrl}/api/interactions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{",
      });

      expect(missing.status).toBe(400);
      expect(await missing.json()).toEqual({ error: "Provide 2 to 8 medications." });
      expect(one.status).toBe(400);
      expect(await one.json()).toEqual({ error: "Choose at least 2 medications." });
      expect(nine.status).toBe(400);
      expect(await nine.json()).toEqual({ error: "Check at most 8 medications at a time." });
      expect(duplicate.status).toBe(400);
      expect(await duplicate.json()).toEqual({ error: "Each RxCUI can appear only once." });
      expect(badRxcui.status).toBe(400);
      expect(await badRxcui.json()).toEqual({ error: "RxCUI must be a number." });
      expect(malformed.status).toBe(400);
      expect(await malformed.json()).toEqual({ error: "Request body must be JSON." });
      expect(calls).toEqual([]);
    });
  });

  it("returns label interaction text and name mentions without calling the retired RxNav interaction API", async () => {
    const calls: string[] = [];
    const fetchImpl: FetchLike = async (url) => {
      calls.push(url);
      const decoded = decodeURIComponent(url);
      if (decoded.includes("/rxcui/11289/properties.json")) {
        return jsonResponse(properties("11289", "warfarin", "IN"));
      }
      if (decoded.includes("/rxcui/1191/properties.json")) {
        return jsonResponse(properties("1191", "aspirin", "IN"));
      }
      if (decoded.includes("openfda.rxcui:11289")) {
        return jsonResponse(label("Avoid aspirin and other drugs that increase bleeding."));
      }
      if (decoded.includes("openfda.rxcui:1191")) {
        return jsonResponse(label("Ask a clinician before using this with warfarin."));
      }
      return jsonResponse({ error: "unexpected" }, 500);
    };

    await withApp(fetchImpl, async (baseUrl) => {
      const response = await postInteractions(baseUrl, [
        { rxcui: "11289", name: "warfarin" },
        { rxcui: "1191", name: "aspirin" },
      ]);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.source).toBe("openfda-drug-interactions");
      expect(body.sourceName).toBe("openFDA drug label, drug_interactions section");
      expect(body.note).toMatch(/does not mean the medicines are safe together/);
      expect(body.medications).toEqual([
        {
          rxcui: "11289",
          name: "warfarin",
          rxnormName: "warfarin",
          ingredientName: "warfarin",
          rxcuiFound: true,
          labelFound: true,
          labelMatch: "rxcui",
          interactionText: "Avoid aspirin and other drugs that increase bleeding.",
          interactionTextTruncated: false,
          mentions: [{ rxcui: "1191", name: "aspirin", matchedTerm: "aspirin" }],
        },
        {
          rxcui: "1191",
          name: "aspirin",
          rxnormName: "aspirin",
          ingredientName: "aspirin",
          rxcuiFound: true,
          labelFound: true,
          labelMatch: "rxcui",
          interactionText: "Ask a clinician before using this with warfarin.",
          interactionTextTruncated: false,
          mentions: [{ rxcui: "11289", name: "warfarin", matchedTerm: "warfarin" }],
        },
      ]);
      expect(calls.some((url) => url.includes("/interaction"))).toBe(false);
    });
  });

  it("says when a label has no interaction text instead of treating that as an error", async () => {
    const fetchImpl: FetchLike = async (url) => {
      const decoded = decodeURIComponent(url);
      if (decoded.includes("/rxcui/1191/properties.json")) return jsonResponse({}, 404);
      if (decoded.includes("/properties.json")) return jsonResponse(properties("11289", "warfarin", "IN"));
      if (decoded.includes("openfda.rxcui:11289")) return jsonResponse(label(null));
      return jsonResponse({}, 404);
    };

    await withApp(fetchImpl, async (baseUrl) => {
      const response = await postInteractions(baseUrl, [
        { rxcui: "11289", name: "warfarin" },
        { rxcui: "1191", name: "aspirin" },
      ]);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.medications[0]).toMatchObject({
        rxcuiFound: true,
        labelFound: true,
        labelMatch: "rxcui",
        interactionText: null,
        mentions: [],
      });
      expect(body.medications[1]).toMatchObject({
        rxcui: "1191",
        rxcuiFound: false,
        labelFound: false,
        interactionText: null,
      });
    });
  });

  it("uses a generic-name label when the RxCUI label has no interaction section", async () => {
    const fetchImpl: FetchLike = async (url) => {
      const decoded = decodeURIComponent(url);
      if (decoded.includes("/rxcui/617314/properties.json")) {
        return jsonResponse(properties("617314", "atorvastatin 10 MG Oral Tablet [Lipitor]", "SBD"));
      }
      if (decoded.includes("/rxcui/21212/properties.json")) {
        return jsonResponse(properties("21212", "clarithromycin", "IN"));
      }
      if (decoded.includes("openfda.rxcui:617314")) return jsonResponse(label(null));
      if (decoded.includes("/related.json")) {
        return jsonResponse({
          relatedGroup: { conceptGroup: [{ conceptProperties: [{ name: "atorvastatin" }] }] },
        });
      }
      if (decoded.includes("generic_name") && decoded.includes("atorvastatin")) {
        return jsonResponse(label("Limit grapefruit juice. See clarithromycin."));
      }
      return jsonResponse({}, 404);
    };

    await withApp(fetchImpl, async (baseUrl) => {
      const response = await postInteractions(baseUrl, [
        { rxcui: "617314", name: "Lipitor" },
        { rxcui: "21212", name: "clarithromycin" },
      ]);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.medications[0]).toMatchObject({
        labelMatch: "generic-name",
        ingredientName: "atorvastatin",
        interactionText: "Limit grapefruit juice. See clarithromycin.",
      });
      expect(body.medications[0].mentions).toEqual([
        { rxcui: "21212", name: "clarithromycin", matchedTerm: "clarithromycin" },
      ]);
    });
  });

  it("does not turn an openFDA failure into an empty result", async () => {
    const fetchImpl: FetchLike = async (url) => {
      const decoded = decodeURIComponent(url);
      if (decoded.includes("/properties.json")) return jsonResponse(properties("11289", "warfarin", "IN"));
      return jsonResponse({ error: "unavailable" }, 500);
    };

    await withApp(fetchImpl, async (baseUrl) => {
      const response = await postInteractions(baseUrl, [
        { rxcui: "11289", name: "warfarin" },
        { rxcui: "1191", name: "aspirin" },
      ]);
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ error: "openFDA returned an error." });
    });
  });

  it("shortens long interaction text", async () => {
    const longText = `${"Bleeding risk. ".repeat(200)}aspirin`;
    const fetchImpl: FetchLike = async (url) => {
      const decoded = decodeURIComponent(url);
      if (decoded.includes("/rxcui/11289/")) return jsonResponse(properties("11289", "warfarin", "IN"));
      if (decoded.includes("/rxcui/1191/")) return jsonResponse(properties("1191", "aspirin", "IN"));
      if (decoded.includes("openfda.rxcui:11289")) return jsonResponse(label(longText));
      if (decoded.includes("openfda.rxcui:1191")) return jsonResponse(label("No extra detail."));
      return jsonResponse({}, 404);
    };

    await withApp(fetchImpl, async (baseUrl) => {
      const response = await postInteractions(baseUrl, [
        { rxcui: "11289", name: "warfarin" },
        { rxcui: "1191", name: "aspirin" },
      ]);
      const body = await response.json();
      expect(body.medications[0].interactionTextTruncated).toBe(true);
      expect(body.medications[0].interactionText.endsWith("…")).toBe(true);
      expect(body.medications[0].interactionText.length).toBeLessThanOrEqual(LABEL_TEXT_LIMIT + 1);
    });
  });

  it("does not store lists when no database is configured", async () => {
    const fetchImpl: FetchLike = async () => jsonResponse({});
    await withApp(fetchImpl, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/lists`);
      expect(response.status).toBe(501);
      expect(await response.json()).toEqual({
        error: "This server does not store medication lists. The shared demo keeps lists in the browser.",
      });
    });
  });
});
