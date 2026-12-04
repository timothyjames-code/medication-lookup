import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { DEFAULT_DATABASE_PATH, openDatabase, resolveDatabasePath, type SqliteDatabase } from "../src/db.js";
import { createListRepository } from "../src/lists.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function withLists(
  run: (baseUrl: string, database: SqliteDatabase) => Promise<void>,
): Promise<void> {
  const database = openDatabase(":memory:");
  const server: Server = createServer(createApp({ database }));
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address() as AddressInfo;

  try {
    await run(`http://127.0.0.1:${address.port}`, database);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    database.close();
  }
}

async function sendJson(url: string, method: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method,
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("database path", () => {
  it("defaults to data/lists.sqlite and honors DATABASE_PATH", () => {
    expect(DEFAULT_DATABASE_PATH).toBe("data/lists.sqlite");
    expect(resolveDatabasePath({})).toBe(DEFAULT_DATABASE_PATH);
    expect(resolveDatabasePath({ DATABASE_PATH: "   " })).toBe(DEFAULT_DATABASE_PATH);
    expect(resolveDatabasePath({ DATABASE_PATH: " custom.sqlite " })).toBe("custom.sqlite");
    expect(resolveDatabasePath({ DATABASE_PATH: ":memory:" })).toBe(":memory:");
  });

  it("reopens lists stored in a database file", () => {
    const directory = mkdtempSync(join(tmpdir(), "medication-lists-"));
    const filename = join(directory, "lists.sqlite");
    try {
      const first = openDatabase(filename);
      const created = createListRepository(first, () => "2026-01-01T00:00:00.000Z").createList("Evening");
      first.close();

      const second = openDatabase(filename);
      const restored = createListRepository(second).getList(created.id);
      second.close();
      expect(restored?.name).toBe("Evening");
      expect(restored?.medications).toEqual([]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("list repository", () => {
  it("orders lists by most recent update and medications by the time they were added", () => {
    const database = openDatabase(":memory:");
    let now = "2026-01-01T00:00:00.000Z";
    const repository = createListRepository(database, () => now);

    const alpha = repository.createList("Alpha");
    now = "2026-01-02T00:00:00.000Z";
    const beta = repository.createList("Beta");
    expect(repository.listLists().map((list) => list.name)).toEqual(["Beta", "Alpha"]);

    now = "2026-01-03T00:00:00.000Z";
    repository.addMedication(alpha.id, "111", "One");
    now = "2026-01-04T00:00:00.000Z";
    repository.addMedication(alpha.id, "222", "Two");
    expect(repository.listLists().map((list) => list.name)).toEqual(["Alpha", "Beta"]);
    expect(repository.getList(alpha.id)?.medications.map((medication) => medication.rxcui)).toEqual([
      "111",
      "222",
    ]);

    now = "2026-01-05T00:00:00.000Z";
    const renamed = repository.renameList(beta.id, "Beta revised");
    expect(renamed.medications).toEqual([]);
    expect(repository.listLists().map((list) => list.name)).toEqual(["Beta revised", "Alpha"]);

    now = "2026-02-01T00:00:00.000Z";
    repository.createList("Cedar");
    repository.createList("Alder");
    expect(repository.listLists().map((list) => list.name).slice(0, 2)).toEqual(["Alder", "Cedar"]);

    database.close();
  });
});

describe("list routes", () => {
  it("creates a list, trims the name, and returns it from the collection and detail routes", async () => {
    await withLists(async (baseUrl) => {
      const createdResponse = await sendJson(`${baseUrl}/api/lists`, "POST", { name: "  Mañana  " });
      expect(createdResponse.status).toBe(201);
      const created = await createdResponse.json();
      expect(created).toMatchObject({
        name: "Mañana",
        medicationCount: 0,
      });
      expect(created.id).toMatch(UUID_PATTERN);
      expect(created.createdAt).toBe(created.updatedAt);

      const collection = await fetch(`${baseUrl}/api/lists`);
      expect(collection.status).toBe(200);
      expect(await collection.json()).toEqual({
        lists: [
          {
            id: created.id,
            name: "Mañana",
            createdAt: created.createdAt,
            updatedAt: created.updatedAt,
            medicationCount: 0,
          },
        ],
      });

      const detail = await fetch(`${baseUrl}/api/lists/${created.id}`);
      expect(detail.status).toBe(200);
      expect(await detail.json()).toEqual({
        id: created.id,
        name: "Mañana",
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
        medications: [],
      });
    });
  });

  it("rejects invalid list names and malformed JSON", async () => {
    await withLists(async (baseUrl) => {
      const missing = await sendJson(`${baseUrl}/api/lists`, "POST", {});
      const blank = await sendJson(`${baseUrl}/api/lists`, "POST", { name: "   " });
      const wrongType = await sendJson(`${baseUrl}/api/lists`, "POST", { name: 12 });
      const tooLong = await sendJson(`${baseUrl}/api/lists`, "POST", { name: "a".repeat(81) });
      const notJson = await fetch(`${baseUrl}/api/lists`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: "{",
      });
      const plainText = await fetch(`${baseUrl}/api/lists`, {
        method: "POST",
        headers: { "content-type": "text/plain", accept: "application/json" },
        body: "Morning",
      });

      expect(missing.status).toBe(400);
      expect(await missing.json()).toEqual({ error: "List name is required." });
      expect(blank.status).toBe(400);
      expect(await blank.json()).toEqual({ error: "List name is required." });
      expect(wrongType.status).toBe(400);
      expect(await wrongType.json()).toEqual({ error: "List name is required." });
      expect(tooLong.status).toBe(400);
      expect(await tooLong.json()).toEqual({ error: "List name must be 80 characters or fewer." });
      expect(notJson.status).toBe(400);
      expect(await notJson.json()).toEqual({ error: "Request body must be JSON." });
      expect(plainText.status).toBe(400);
      expect(await plainText.json()).toEqual({ error: "List name is required." });

      const tooLarge = await fetch(`${baseUrl}/api/lists`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ name: "a".repeat(20_000) }),
      });
      expect(tooLarge.status).toBe(413);
      expect(await tooLarge.json()).toEqual({ error: "Request body is too large." });

      const collection = await fetch(`${baseUrl}/api/lists`);
      expect(await collection.json()).toEqual({ lists: [] });
    });
  });

  it("stores a list name literally", async () => {
    await withLists(async (baseUrl) => {
      const name = "Robert'); DROP TABLE lists;--";
      const created = await sendJson(`${baseUrl}/api/lists`, "POST", { name });
      expect(created.status).toBe(201);
      const body = await created.json();
      const collection = await fetch(`${baseUrl}/api/lists`);
      expect(collection.status).toBe(200);
      expect(await collection.json()).toEqual({
        lists: [
          {
            id: body.id,
            name,
            createdAt: body.createdAt,
            updatedAt: body.updatedAt,
            medicationCount: 0,
          },
        ],
      });
    });
  });

  it("returns 400 for a bad list id and 404 when the list does not exist", async () => {
    await withLists(async (baseUrl) => {
      const missing = await fetch(`${baseUrl}/api/lists/11111111-1111-4111-8111-111111111111`);
      const invalid = await fetch(`${baseUrl}/api/lists/not-a-uuid`);

      expect(missing.status).toBe(404);
      expect(await missing.json()).toEqual({ error: "List not found." });
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({ error: "List id must be a UUID." });
    });
  });

  it("renames a list and keeps its medications", async () => {
    await withLists(async (baseUrl) => {
      const created = await (await sendJson(`${baseUrl}/api/lists`, "POST", { name: "Morning" })).json();
      await sendJson(`${baseUrl}/api/lists/${created.id}/medications`, "POST", {
        rxcui: "617314",
        name: "atorvastatin 10 MG Oral Tablet [Lipitor]",
      });

      const renamed = await sendJson(`${baseUrl}/api/lists/${created.id}`, "PATCH", { name: "  Evening  " });
      expect(renamed.status).toBe(200);
      const body = await renamed.json();
      expect(body.name).toBe("Evening");
      expect(body.medications).toEqual([
        {
          rxcui: "617314",
          name: "atorvastatin 10 MG Oral Tablet [Lipitor]",
          addedAt: expect.any(String),
        },
      ]);

      const upperId = String(created.id).toUpperCase();
      const byUpper = await fetch(`${baseUrl}/api/lists/${upperId}`);
      expect(byUpper.status).toBe(200);
      expect((await byUpper.json()).name).toBe("Evening");
    });
  });

  it("rejects an invalid rename and a rename of a missing list", async () => {
    await withLists(async (baseUrl) => {
      const created = await (await sendJson(`${baseUrl}/api/lists`, "POST", { name: "Morning" })).json();
      const blank = await sendJson(`${baseUrl}/api/lists/${created.id}`, "PATCH", { name: " " });
      const missing = await sendJson(
        `${baseUrl}/api/lists/11111111-1111-4111-8111-111111111111`,
        "PATCH",
        { name: "Evening" },
      );
      const invalid = await sendJson(`${baseUrl}/api/lists/nope`, "PATCH", { name: "Evening" });

      expect(blank.status).toBe(400);
      expect(await blank.json()).toEqual({ error: "List name is required." });
      expect(missing.status).toBe(404);
      expect(await missing.json()).toEqual({ error: "List not found." });
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({ error: "List id must be a UUID." });

      const detail = await fetch(`${baseUrl}/api/lists/${created.id}`);
      expect((await detail.json()).name).toBe("Morning");
    });
  });

  it("deletes a list and its medications", async () => {
    await withLists(async (baseUrl, database) => {
      const created = await (await sendJson(`${baseUrl}/api/lists`, "POST", { name: "Morning" })).json();
      await sendJson(`${baseUrl}/api/lists/${created.id}/medications`, "POST", {
        rxcui: "617314",
        name: "Lipitor",
      });

      const deleted = await fetch(`${baseUrl}/api/lists/${created.id}`, { method: "DELETE" });
      expect(deleted.status).toBe(204);
      expect(await deleted.text()).toBe("");

      const detail = await fetch(`${baseUrl}/api/lists/${created.id}`);
      expect(detail.status).toBe(404);
      const row = database.prepare("SELECT COUNT(*) AS count FROM list_medications").get() as { count: number };
      expect(row.count).toBe(0);

      const missing = await fetch(`${baseUrl}/api/lists/${created.id}`, { method: "DELETE" });
      const invalid = await fetch(`${baseUrl}/api/lists/nope`, { method: "DELETE" });
      expect(missing.status).toBe(404);
      expect(await missing.json()).toEqual({ error: "List not found." });
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({ error: "List id must be a UUID." });
    });
  });

  it("adds a medication and reports the count", async () => {
    await withLists(async (baseUrl) => {
      const first = await (await sendJson(`${baseUrl}/api/lists`, "POST", { name: "Morning" })).json();
      const second = await (await sendJson(`${baseUrl}/api/lists`, "POST", { name: "Evening" })).json();

      const added = await sendJson(`${baseUrl}/api/lists/${first.id}/medications`, "POST", {
        rxcui: " 617314 ",
        name: "  atorvastatin 10 MG Oral Tablet [Lipitor]  ",
      });
      expect(added.status).toBe(201);
      expect(await added.json()).toEqual({
        rxcui: "617314",
        name: "atorvastatin 10 MG Oral Tablet [Lipitor]",
        addedAt: expect.any(String),
      });

      const detail = await fetch(`${baseUrl}/api/lists/${first.id}`);
      expect((await detail.json()).medications).toEqual([
        {
          rxcui: "617314",
          name: "atorvastatin 10 MG Oral Tablet [Lipitor]",
          addedAt: expect.any(String),
        },
      ]);

      const collection = await fetch(`${baseUrl}/api/lists`);
      const lists = (await collection.json()).lists as { id: string; medicationCount: number }[];
      expect(lists.find((list) => list.id === first.id)?.medicationCount).toBe(1);
      expect(lists.find((list) => list.id === second.id)?.medicationCount).toBe(0);

      const other = await sendJson(`${baseUrl}/api/lists/${second.id}/medications`, "POST", {
        rxcui: "617314",
        name: "Lipitor",
      });
      expect(other.status).toBe(201);
    });
  });

  it("rejects invalid medications, duplicates, and a missing list", async () => {
    await withLists(async (baseUrl) => {
      const created = await (await sendJson(`${baseUrl}/api/lists`, "POST", { name: "Morning" })).json();
      const url = `${baseUrl}/api/lists/${created.id}/medications`;

      const missingRxcui = await sendJson(url, "POST", { name: "Lipitor" });
      const badRxcui = await sendJson(url, "POST", { rxcui: "abc", name: "Lipitor" });
      const numericRxcui = await sendJson(url, "POST", { rxcui: 617314, name: "Lipitor" });
      const missingName = await sendJson(url, "POST", { rxcui: "617314" });
      const blankName = await sendJson(url, "POST", { rxcui: "617314", name: "  " });
      const longName = await sendJson(url, "POST", { rxcui: "617314", name: "a".repeat(501) });
      const missingList = await sendJson(
        `${baseUrl}/api/lists/11111111-1111-4111-8111-111111111111/medications`,
        "POST",
        { rxcui: "617314", name: "Lipitor" },
      );
      const badList = await sendJson(`${baseUrl}/api/lists/nope/medications`, "POST", {
        rxcui: "617314",
        name: "Lipitor",
      });

      expect(missingRxcui.status).toBe(400);
      expect(await missingRxcui.json()).toEqual({ error: "RxCUI is required." });
      expect(badRxcui.status).toBe(400);
      expect(await badRxcui.json()).toEqual({ error: "RxCUI must be a number." });
      expect(numericRxcui.status).toBe(400);
      expect(await numericRxcui.json()).toEqual({ error: "RxCUI is required." });
      expect(missingName.status).toBe(400);
      expect(await missingName.json()).toEqual({ error: "Medication name is required." });
      expect(blankName.status).toBe(400);
      expect(await blankName.json()).toEqual({ error: "Medication name is required." });
      expect(longName.status).toBe(400);
      expect(await longName.json()).toEqual({ error: "Medication name must be 500 characters or fewer." });
      expect(missingList.status).toBe(404);
      expect(await missingList.json()).toEqual({ error: "List not found." });
      expect(badList.status).toBe(400);
      expect(await badList.json()).toEqual({ error: "List id must be a UUID." });

      const added = await sendJson(url, "POST", { rxcui: "617314", name: "Lipitor" });
      expect(added.status).toBe(201);
      const duplicate = await sendJson(url, "POST", { rxcui: "617314", name: "Lipitor again" });
      expect(duplicate.status).toBe(409);
      expect(await duplicate.json()).toEqual({ error: "This medication is already on the list." });

      const detail = await fetch(`${baseUrl}/api/lists/${created.id}`);
      const medications = (await detail.json()).medications as { name: string }[];
      expect(medications).toHaveLength(1);
      expect(medications[0]?.name).toBe("Lipitor");
    });
  });

  it("removes a medication and reports when it is already gone", async () => {
    await withLists(async (baseUrl) => {
      const created = await (await sendJson(`${baseUrl}/api/lists`, "POST", { name: "Morning" })).json();
      await sendJson(`${baseUrl}/api/lists/${created.id}/medications`, "POST", {
        rxcui: "617314",
        name: "Lipitor",
      });
      await sendJson(`${baseUrl}/api/lists/${created.id}/medications`, "POST", {
        rxcui: "153165",
        name: "Lipitor brand",
      });

      const removed = await fetch(`${baseUrl}/api/lists/${created.id}/medications/617314`, { method: "DELETE" });
      expect(removed.status).toBe(204);
      expect(await removed.text()).toBe("");

      const detail = await fetch(`${baseUrl}/api/lists/${created.id}`);
      expect((await detail.json()).medications.map((medication: { rxcui: string }) => medication.rxcui)).toEqual([
        "153165",
      ]);

      const again = await fetch(`${baseUrl}/api/lists/${created.id}/medications/617314`, { method: "DELETE" });
      const missingList = await fetch(
        `${baseUrl}/api/lists/11111111-1111-4111-8111-111111111111/medications/617314`,
        { method: "DELETE" },
      );
      const badRxcui = await fetch(`${baseUrl}/api/lists/${created.id}/medications/nope`, { method: "DELETE" });
      const badList = await fetch(`${baseUrl}/api/lists/nope/medications/617314`, { method: "DELETE" });

      expect(again.status).toBe(404);
      expect(await again.json()).toEqual({ error: "Medication is not on this list." });
      expect(missingList.status).toBe(404);
      expect(await missingList.json()).toEqual({ error: "List not found." });
      expect(badRxcui.status).toBe(400);
      expect(await badRxcui.json()).toEqual({ error: "RxCUI must be a number." });
      expect(badList.status).toBe(400);
      expect(await badList.json()).toEqual({ error: "List id must be a UUID." });
    });
  });

  it("keeps lists on one app separate from another in-memory app", async () => {
    await withLists(async (baseUrl) => {
      const created = await sendJson(`${baseUrl}/api/lists`, "POST", { name: "Morning" });
      expect(created.status).toBe(201);
    });

    await withLists(async (baseUrl) => {
      const collection = await fetch(`${baseUrl}/api/lists`);
      expect(await collection.json()).toEqual({ lists: [] });
    });
  });
});
