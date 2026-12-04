import {
  addListMedication as addListMedicationRequest,
  createList as createListRequest,
  deleteList as deleteListRequest,
  fetchList as fetchListRequest,
  fetchLists as fetchListsRequest,
  removeListMedication as removeListMedicationRequest,
} from "./api";
import {
  browserAddMedication,
  browserCreateList,
  browserDeleteList,
  browserFetchList,
  browserFetchLists,
  browserRemoveMedication,
} from "./browser-lists";
import type { ListMedication, MedicationList, MedicationListSummary } from "./types";

export function listsUseBrowser(): boolean {
  const setting = import.meta.env.VITE_LIST_STORAGE;
  if (setting === "browser") return true;
  if (setting === "api") return false;
  return import.meta.env.PROD;
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("The operation was aborted.", "AbortError");
}

export async function fetchLists(signal: AbortSignal): Promise<MedicationListSummary[]> {
  throwIfAborted(signal);
  if (listsUseBrowser()) return browserFetchLists();
  return fetchListsRequest(signal);
}

export async function fetchList(id: string, signal: AbortSignal): Promise<MedicationList> {
  throwIfAborted(signal);
  if (!listsUseBrowser()) return fetchListRequest(id, signal);
  const list = browserFetchList(id);
  if (!list) throw new Error("List not found.");
  return list;
}

export async function createList(name: string, signal: AbortSignal): Promise<MedicationListSummary> {
  throwIfAborted(signal);
  if (listsUseBrowser()) return browserCreateList(name);
  return createListRequest(name, signal);
}

export async function deleteList(id: string, signal: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  if (!listsUseBrowser()) {
    await deleteListRequest(id, signal);
    return;
  }
  if (!browserDeleteList(id)) throw new Error("List not found.");
}

export async function addListMedication(
  listId: string,
  medication: { rxcui: string; name: string },
  signal: AbortSignal,
): Promise<ListMedication> {
  throwIfAborted(signal);
  if (!listsUseBrowser()) return addListMedicationRequest(listId, medication, signal);
  const saved = browserAddMedication(listId, medication);
  if (!saved) throw new Error("List not found.");
  return saved;
}

export async function removeListMedication(listId: string, rxcui: string, signal: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  if (!listsUseBrowser()) {
    await removeListMedicationRequest(listId, rxcui, signal);
    return;
  }
  if (!browserRemoveMedication(listId, rxcui)) throw new Error("Medication is not on this list.");
}
