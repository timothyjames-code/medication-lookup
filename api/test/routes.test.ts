import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { FetchLike } from "../src/http.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function withServer(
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

describe("drug routes", () => {
  it("rejects a missing or too-short search without calling upstream", async () => {
    const calls: string[] = [];
    const fetchImpl: FetchLike = async (url) => {
      calls.push(url);
      return jsonResponse({});
    };

    await withServer(fetchImpl, async (baseUrl) => {
      const missing = await fetch(`${baseUrl}/api/drugs/search`);
      const short = await fetch(`${baseUrl}/api/drugs/search?q=%20a%20`);

      expect(missing.status).toBe(400);
      expect(await missing.json()).toEqual({ error: "Query parameter q is required." });
      expect(short.status).toBe(400);
      expect(await short.json()).toEqual({ error: "Enter at least 2 characters." });
      expect(calls).toEqual([]);
    });
  });

  it("returns normalized search JSON from a mocked RxNav response", async () => {
    const fetchImpl: FetchLike = async (url) => {
      expect(url).toContain("/drugs.json?name=lipitor");
      return jsonResponse({
        drugGroup: {
          conceptGroup: [
            {
              tty: "BN",
              conceptProperties: [{ rxcui: "153165", name: "Lipitor", tty: "BN", suppress: "N" }],
            },
          ],
        },
      });
    };

    await withServer(fetchImpl, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/drugs/search?q=lipitor`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        query: "lipitor",
        results: [{ rxcui: "153165", name: "Lipitor", termType: "BN" }],
      });
    });
  });

  it("rejects an RxCUI that is not a number", async () => {
    const fetchImpl: FetchLike = async () => jsonResponse({});

    await withServer(fetchImpl, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/drugs/not-a-drug`);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "RxCUI must be a number." });
    });
  });
});
