import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

const searchBody = {
  query: "lipitor",
  results: [
    {
      rxcui: "617314",
      name: "atorvastatin 10 MG Oral Tablet [Lipitor]",
      termType: "SBD",
    },
  ],
};

const labelBody = {
  rxcui: "617314",
  name: "atorvastatin 10 MG Oral Tablet [Lipitor]",
  termType: "SBD",
  brandNames: ["Lipitor"],
  genericNames: ["ATORVASTATIN CALCIUM"],
  manufacturer: "Viatris Specialty LLC",
  indications: "To reduce the risk of myocardial infarction.",
  warnings: "Watch liver enzymes.",
  dosage: "Take once daily.",
  labelFound: true,
  labelMatch: "rxcui",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("medication lookup page", () => {
  it("searches a drug name and shows label details for the selected result", async () => {
    let releaseSearch: ((response: Response) => void) | undefined;
    const searchPending = new Promise<Response>((resolve) => {
      releaseSearch = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/drugs/search")) return searchPending;
        if (url.includes("/api/drugs/617314")) {
          return Promise.resolve(
            new Response(JSON.stringify(labelBody), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          );
        }
        if (url.includes("/api/lists")) {
          return Promise.resolve(
            new Response(JSON.stringify({ lists: [] }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          );
        }
        return Promise.resolve(new Response("not found", { status: 404 }));
      }),
    );

    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByRole("note")).toHaveTextContent(/not medical advice/i);
    await user.type(screen.getByLabelText("Drug name"), "lipitor");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(await screen.findByText("Searching...")).toBeInTheDocument();
    releaseSearch?.(
      new Response(JSON.stringify(searchBody), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const resultButton = await screen.findByRole("button", {
      name: /atorvastatin 10 MG Oral Tablet \[Lipitor\].*RxCUI 617314/i,
    });
    await user.click(resultButton);

    expect(await screen.findByText("To reduce the risk of myocardial infarction.")).toBeInTheDocument();
    expect(screen.getByText("Viatris Specialty LLC")).toBeInTheDocument();
    expect(screen.getByText("ATORVASTATIN CALCIUM")).toBeInTheDocument();
    expect(screen.getByText("Take once daily.")).toBeInTheDocument();
  });

  it("shows an error when search fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes("/api/lists")) {
          return new Response(JSON.stringify({ lists: [] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ error: "RxNav could not be reached." }), { status: 502 });
      }),
    );

    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText("Drug name"), "lipitor");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(await screen.findByText("RxNav could not be reached.")).toBeInTheDocument();
    expect(screen.getByText("No names to show yet.")).toBeInTheDocument();
  });
});
