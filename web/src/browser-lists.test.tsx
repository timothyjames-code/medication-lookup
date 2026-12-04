import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("browser list storage", () => {
  it("keeps a list in this browser and does not call the lists API", async () => {
    vi.stubEnv("VITE_LIST_STORAGE", "browser");
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/lists")) throw new Error(`Lists API should not be called: ${url}`);
      return new Response(JSON.stringify({ lists: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    const first = render(<App />);
    expect(await screen.findByText(/saved in this browser only/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText("New list"), "Morning meds");
    await user.click(screen.getByRole("button", { name: "Create list" }));
    expect(await screen.findByRole("button", { name: "Morning meds 0 medications" })).toBeInTheDocument();
    expect(screen.getByText("No medications on this list.")).toBeInTheDocument();

    first.unmount();
    render(<App />);
    expect(await screen.findByRole("button", { name: "Morning meds 0 medications" })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes("/api/lists"))).toBe(false);
  });
});
