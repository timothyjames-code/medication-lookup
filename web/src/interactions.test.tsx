import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

const warfarin = { rxcui: "11289", name: "warfarin", addedAt: "2026-01-02T00:00:00.000Z" };
const aspirin = { rxcui: "1191", name: "aspirin", addedAt: "2026-01-03T00:00:00.000Z" };

function listWith(medications: { rxcui: string; name: string; addedAt: string }[]) {
  return {
    id: "list-1",
    name: "Morning meds",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    medications,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function installFetch(options: {
  medications: { rxcui: string; name: string; addedAt: string }[];
  interaction?: unknown;
  interactionStatus?: number;
}) {
  const list = listWith(options.medications);
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    if (url.pathname === "/api/lists" && method === "GET") {
      return jsonResponse({
        lists: [
          {
            id: list.id,
            name: list.name,
            createdAt: list.createdAt,
            updatedAt: list.updatedAt,
            medicationCount: list.medications.length,
          },
        ],
      });
    }
    if (url.pathname === "/api/lists/list-1" && method === "GET") return jsonResponse(list);
    if (url.pathname === "/api/interactions" && method === "POST") {
      return jsonResponse(
        options.interaction ?? { error: "openFDA returned an error." },
        options.interactionStatus ?? 200,
      );
    }
    throw new Error(`Unexpected ${method} ${url.pathname}`);
  });
}

const report = {
  source: "openfda-drug-interactions",
  sourceName: "openFDA drug label, drug_interactions section",
  sourceUrl: "https://open.fda.gov/apis/drug/label/",
  note: "No interaction text found does not mean the medicines are safe together.",
  medications: [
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
      labelMatch: "generic-name",
      interactionText: null,
      interactionTextTruncated: false,
      mentions: [],
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openList() {
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole("button", { name: /^Morning meds/ }));
  return user;
}

describe("interaction text", () => {
  it("shows label text, a name mention, and that missing text is not a safety finding", async () => {
    vi.stubGlobal("fetch", installFetch({ medications: [warfarin, aspirin], interaction: report }));
    const user = await openList();

    expect(screen.getByText(/No interaction text found does not mean the medicines are safe together/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Look up interaction text" }));

    expect(await screen.findByText("Avoid aspirin and other drugs that increase bleeding.")).toBeInTheDocument();
    expect(screen.getByText(/This label text mentions aspirin/)).toBeInTheDocument();
    expect(
      screen.getByText(/No interaction text found in the openFDA label for this medication/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/The text below is from a label matched on the generic name/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "openFDA drug label, drug_interactions section" })).toHaveAttribute(
      "href",
      "https://open.fda.gov/apis/drug/label/",
    );
    expect(screen.getByText(/not medical advice/i)).toBeInTheDocument();
  });

  it("asks for two medications before looking up interaction text", async () => {
    vi.stubGlobal("fetch", installFetch({ medications: [warfarin] }));
    await openList();
    expect(screen.getByText("Add at least two medications to look up interaction text.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Look up interaction text" })).not.toBeInTheDocument();
  });

  it("shows an error when the interaction lookup fails", async () => {
    vi.stubGlobal(
      "fetch",
      installFetch({ medications: [warfarin, aspirin], interactionStatus: 502 }),
    );
    const user = await openList();
    await user.click(screen.getByRole("button", { name: "Look up interaction text" }));
    expect(await screen.findByText("openFDA returned an error.")).toBeInTheDocument();
    expect(screen.queryByText(/safe to take/i)).not.toBeInTheDocument();
  });
});
