import { randomUUID } from "node:crypto";
import type { SqliteDatabase } from "./db.js";
import { ConflictError, NotFoundError } from "./errors.js";
import type { ListMedication, MedicationList, MedicationListSummary } from "./types.js";

interface SummaryRow {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  medication_count: number;
}

interface ListRow {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

interface MedicationRow {
  rxcui: string;
  name: string;
  added_at: string;
}

interface IdRow {
  id: string;
}

export interface ListRepository {
  createList(name: string): MedicationListSummary;
  listLists(): MedicationListSummary[];
  getList(id: string): MedicationList | null;
  renameList(id: string, name: string): MedicationList;
  deleteList(id: string): void;
  addMedication(listId: string, rxcui: string, name: string): ListMedication;
  removeMedication(listId: string, rxcui: string): void;
}

function toSummary(row: SummaryRow): MedicationListSummary {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    medicationCount: row.medication_count,
  };
}

function toMedication(row: MedicationRow): ListMedication {
  return {
    rxcui: row.rxcui,
    name: row.name,
    addedAt: row.added_at,
  };
}

export function createListRepository(
  database: SqliteDatabase,
  now: () => string = () => new Date().toISOString(),
): ListRepository {
  const insertList = database.prepare(
    "INSERT INTO lists (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
  );
  const selectSummaries = database.prepare<[], SummaryRow>(`
    SELECT
      lists.id,
      lists.name,
      lists.created_at,
      lists.updated_at,
      COUNT(list_medications.rxcui) AS medication_count
    FROM lists
    LEFT JOIN list_medications ON list_medications.list_id = lists.id
    GROUP BY lists.id
    ORDER BY lists.updated_at DESC, lists.name COLLATE NOCASE ASC, lists.id ASC
  `);
  const selectList = database.prepare<[string], ListRow>(
    "SELECT id, name, created_at, updated_at FROM lists WHERE id = ?",
  );
  const selectMedications = database.prepare<[string], MedicationRow>(`
    SELECT rxcui, name, added_at
    FROM list_medications
    WHERE list_id = ?
    ORDER BY added_at ASC, rxcui ASC
  `);
  const selectListId = database.prepare<[string], IdRow>("SELECT id FROM lists WHERE id = ?");
  const rename = database.prepare("UPDATE lists SET name = ?, updated_at = ? WHERE id = ?");
  const removeList = database.prepare("DELETE FROM lists WHERE id = ?");
  const touchList = database.prepare("UPDATE lists SET updated_at = ? WHERE id = ?");
  const selectMedication = database.prepare<[string, string], { rxcui: string }>(
    "SELECT rxcui FROM list_medications WHERE list_id = ? AND rxcui = ?",
  );
  const insertMedication = database.prepare(
    "INSERT INTO list_medications (list_id, rxcui, name, added_at) VALUES (?, ?, ?, ?)",
  );
  const deleteMedication = database.prepare(
    "DELETE FROM list_medications WHERE list_id = ? AND rxcui = ?",
  );

  function requireList(id: string): MedicationList {
    const list = getList(id);
    if (!list) throw new NotFoundError("List not found.");
    return list;
  }

  function getList(id: string): MedicationList | null {
    const row = selectList.get(id);
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      medications: selectMedications.all(id).map(toMedication),
    };
  }

  function createList(name: string): MedicationListSummary {
    const id = randomUUID();
    const timestamp = now();
    insertList.run(id, name, timestamp, timestamp);
    return {
      id,
      name,
      createdAt: timestamp,
      updatedAt: timestamp,
      medicationCount: 0,
    };
  }

  function listLists(): MedicationListSummary[] {
    return selectSummaries.all().map(toSummary);
  }

  function renameList(id: string, name: string): MedicationList {
    const timestamp = now();
    const result = rename.run(name, timestamp, id);
    if (result.changes === 0) throw new NotFoundError("List not found.");
    return requireList(id);
  }

  function deleteList(id: string): void {
    const result = removeList.run(id);
    if (result.changes === 0) throw new NotFoundError("List not found.");
  }

  const addMedication = database.transaction((listId: string, rxcui: string, name: string): ListMedication => {
    if (!selectListId.get(listId)) throw new NotFoundError("List not found.");
    if (selectMedication.get(listId, rxcui)) {
      throw new ConflictError("This medication is already on the list.");
    }

    const addedAt = now();
    insertMedication.run(listId, rxcui, name, addedAt);
    touchList.run(addedAt, listId);
    return { rxcui, name, addedAt };
  });

  const removeMedication = database.transaction((listId: string, rxcui: string): void => {
    if (!selectListId.get(listId)) throw new NotFoundError("List not found.");
    const result = deleteMedication.run(listId, rxcui);
    if (result.changes === 0) throw new NotFoundError("Medication is not on this list.");
    touchList.run(now(), listId);
  });

  return {
    createList,
    listLists,
    getList,
    renameList,
    deleteList,
    addMedication,
    removeMedication,
  };
}
