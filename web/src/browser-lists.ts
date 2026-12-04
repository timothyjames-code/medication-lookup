import type { ListMedication, MedicationList, MedicationListSummary } from "./types";

const STORAGE_KEY = "medication-lookup.lists.v1";

function readLists(): MedicationList[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isStoredList);
  } catch {
    return [];
  }
}

function writeLists(lists: MedicationList[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(lists));
}

function isStoredList(value: unknown): value is MedicationList {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.name === "string" &&
    typeof record.createdAt === "string" &&
    typeof record.updatedAt === "string" &&
    Array.isArray(record.medications)
  );
}

function toSummary(list: MedicationList): MedicationListSummary {
  return {
    id: list.id,
    name: list.name,
    createdAt: list.createdAt,
    updatedAt: list.updatedAt,
    medicationCount: list.medications.length,
  };
}

export function browserFetchLists(): MedicationListSummary[] {
  return readLists().map(toSummary);
}

export function browserFetchList(id: string): MedicationList | null {
  return readLists().find((list) => list.id === id) ?? null;
}

export function browserCreateList(name: string): MedicationListSummary {
  const now = new Date().toISOString();
  const list: MedicationList = {
    id: crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    medications: [],
  };
  const lists = readLists();
  lists.unshift(list);
  writeLists(lists);
  return toSummary(list);
}

export function browserDeleteList(id: string): boolean {
  const lists = readLists();
  const next = lists.filter((list) => list.id !== id);
  if (next.length === lists.length) return false;
  writeLists(next);
  return true;
}

export function browserAddMedication(
  listId: string,
  medication: { rxcui: string; name: string },
): ListMedication | null {
  const lists = readLists();
  const list = lists.find((item) => item.id === listId);
  if (!list) return null;
  if (list.medications.some((item) => item.rxcui === medication.rxcui)) {
    throw new Error("This medication is already on the list.");
  }
  const saved: ListMedication = {
    rxcui: medication.rxcui,
    name: medication.name,
    addedAt: new Date().toISOString(),
  };
  list.medications.push(saved);
  list.updatedAt = saved.addedAt;
  writeLists(lists);
  return saved;
}

export function browserRemoveMedication(listId: string, rxcui: string): boolean {
  const lists = readLists();
  const list = lists.find((item) => item.id === listId);
  if (!list) return false;
  const next = list.medications.filter((item) => item.rxcui !== rxcui);
  if (next.length === list.medications.length) return false;
  list.medications = next;
  list.updatedAt = new Date().toISOString();
  writeLists(lists);
  return true;
}
