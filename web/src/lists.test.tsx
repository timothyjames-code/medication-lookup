import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

const lipitor = {
  rxcui: "617314",
  name: "atorvastatin 10 MG Oral Tablet [Lipitor]",
  termType: "SBD",
};

interface FakeMedication {
  rxcui: string;
  name: string;
  addedAt: string;
}

interface FakeList {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  medications: FakeMedication[];
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function installApi(options?: { failCreateWith?: string; failAddWith?: string }) {
  const lists: FakeList[] = [];
  let sequence = 0;

  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    const path = url.pathname;

    if (path === "/api/drugs/search") {
      return jsonResponse({
        query: url.searchParams.get("q") ?? "",
        results: [lipitor],
      });
    }

    if (path === "/api/lists" && method === "GET") {
      return jsonResponse({
        lists: lists.map((list) => ({
          id: list.id,
          name: list.name,
          createdAt: list.createdAt,
          updatedAt: list.updatedAt,
          medicationCount: list.medications.length,
        })),
      });
    }

    if (path === "/api/lists" && method === "POST") {
      if (options?.failCreateWith) return jsonResponse({ error: options.failCreateWith }, 400);
      const body = JSON.parse(String(init?.body)) as { name?: string };
      sequence += 1;
      const created: FakeList = {
        id: `list-${sequence}`,
        name: body.name ?? "",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        medications: [],
      };
      lists.unshift(created);
      return jsonResponse(
        {
          id: created.id,
          name: created.name,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
          medicationCount: 0,
        },
        201,
      );
    }

    const medicationMatch = path.match(/^\/api\/lists\/([^/]+)\/medications(?:\/([^/]+))?$/);
    if (medicationMatch) {
      const listId = medicationMatch[1];
      const rxcui = medicationMatch[2];
      if (!listId) throw new Error(`Unexpected ${method} ${path}`);
      const list = lists.find((item) => item.id === listId);
      if (!list) return jsonResponse({ error: "List not found." }, 404);

      if (method === "POST" && !rxcui) {
        if (options?.failAddWith) return jsonResponse({ error: options.failAddWith }, 409);
        const body = JSON.parse(String(init?.body)) as { rxcui?: string; name?: string };
        const medication: FakeMedication = {
          rxcui: body.rxcui ?? "",
          name: body.name ?? "",
          addedAt: "2026-01-02T00:00:00.000Z",
        };
        list.medications.push(medication);
        return jsonResponse(medication, 201);
      }

      if (method === "DELETE" && rxcui) {
        const index = list.medications.findIndex((medication) => medication.rxcui === decodeURIComponent(rxcui));
        if (index === -1) return jsonResponse({ error: "Medication is not on this list." }, 404);
        list.medications.splice(index, 1);
        return new Response(null, { status: 204 });
      }
    }

    const detailMatch = path.match(/^\/api\/lists\/([^/]+)$/);
    const listId = detailMatch?.[1];
    if (listId && method === "GET") {
      const list = lists.find((item) => item.id === listId);
      if (!list) return jsonResponse({ error: "List not found." }, 404);
      return jsonResponse({
        id: list.id,
        name: list.name,
        createdAt: list.createdAt,
        updatedAt: list.updatedAt,
        medications: list.medications,
      });
    }

    if (listId && method === "DELETE") {
      const index = lists.findIndex((item) => item.id === listId);
      if (index === -1) return jsonResponse({ error: "List not found." }, 404);
      lists.splice(index, 1);
      return new Response(null, { status: 204 });
    }

    throw new Error(`Unexpected ${method} ${path}`);
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("saved medication lists", () => {
  it("shows a loading state and then an empty lists panel", async () => {
    let release: ((response: Response) => void) | undefined;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (String(input).includes("/api/lists")) return pending;
        return Promise.resolve(new Response("not found", { status: 404 }));
      }),
    );

    render(<App />);
    expect(screen.getByText("Loading lists...")).toBeInTheDocument();
    release?.(
      jsonResponse({ lists: [] }),
    );
    expect(await screen.findByText("No lists yet.")).toBeInTheDocument();
    expect(screen.getByText("Lists are stored in the API database. There are no accounts.")).toBeInTheDocument();
  });

  it("asks for a list name before creating one", async () => {
    const fetchMock = installApi();
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText("No lists yet.");
    await user.click(screen.getByRole("button", { name: "Create list" }));

    expect(await screen.findByText("List name is required.")).toBeInTheDocument();
    const methods = fetchMock.mock.calls.map((call) => {
      const init = call[1] as RequestInit | undefined;
      return init?.method ?? "GET";
    });
    expect(methods).not.toContain("POST");
  });

  it("shows an error when creating a list fails", async () => {
    vi.stubGlobal("fetch", installApi({ failCreateWith: "List name must be 80 characters or fewer." }));
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText("No lists yet.");
    await user.type(screen.getByLabelText("New list"), "Morning meds");
    await user.click(screen.getByRole("button", { name: "Create list" }));

    expect(await screen.findByText("List name must be 80 characters or fewer.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Morning meds/ })).not.toBeInTheDocument();
  });

  it("shows a load error and retries", async () => {
    let failLoad = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "http://localhost");
        if (url.pathname === "/api/lists" && (init?.method ?? "GET") === "GET") {
          if (failLoad) return jsonResponse({ error: "Unexpected server error." }, 500);
          return jsonResponse({ lists: [] });
        }
        throw new Error(`Unexpected ${url.pathname}`);
      }),
    );
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText("Unexpected server error.")).toBeInTheDocument();
    failLoad = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No lists yet.")).toBeInTheDocument();
    expect(screen.queryByText("Unexpected server error.")).not.toBeInTheDocument();
  });

  it("creates a list, adds a search result, and removes it", async () => {
    vi.stubGlobal("fetch", installApi());
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText("No lists yet.");
    await user.type(screen.getByLabelText("New list"), "Morning meds");
    await user.click(screen.getByRole("button", { name: "Create list" }));

    expect(await screen.findByRole("button", { name: "Morning meds 0 medications" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("No medications on this list.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Drug name"), "lipitor");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.click(
      await screen.findByRole("button", { name: `Add ${lipitor.name} to Morning meds` }),
    );

    const listsRegion = screen.getByRole("region", { name: "My lists" });
    expect(await within(listsRegion).findByText(lipitor.name)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Morning meds 1 medication" })).toBeInTheDocument();
    expect(screen.getByText(`Added ${lipitor.name} to Morning meds.`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `${lipitor.name} is on Morning meds` })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: `Remove ${lipitor.name}` }));
    expect(await screen.findByText("No medications on this list.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Morning meds 0 medications" })).toBeInTheDocument();
    expect(within(listsRegion).queryByText(lipitor.name)).not.toBeInTheDocument();
  });

  it("shows an error when adding a medication fails", async () => {
    vi.stubGlobal("fetch", installApi({ failAddWith: "This medication is already on the list." }));
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText("No lists yet.");
    await user.type(screen.getByLabelText("New list"), "Morning meds");
    await user.click(screen.getByRole("button", { name: "Create list" }));
    await screen.findByText("No medications on this list.");

    await user.type(screen.getByLabelText("Drug name"), "lipitor");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.click(await screen.findByRole("button", { name: `Add ${lipitor.name} to Morning meds` }));

    expect(await screen.findByText("This medication is already on the list.")).toBeInTheDocument();
    expect(screen.getByText("No medications on this list.")).toBeInTheDocument();
  });

  it("deletes a list", async () => {
    vi.stubGlobal("fetch", installApi());
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText("No lists yet.");
    await user.type(screen.getByLabelText("New list"), "Morning meds");
    await user.click(screen.getByRole("button", { name: "Create list" }));
    await screen.findByRole("button", { name: "Morning meds 0 medications" });

    await user.click(screen.getByRole("button", { name: "Delete Morning meds" }));

    expect(await screen.findByText("No lists yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Morning meds/ })).not.toBeInTheDocument();
    expect(screen.queryByText("No medications on this list.")).not.toBeInTheDocument();
  });
});
