import { useCallback, useEffect, useRef, useState } from "react";
import {
  addListMedication,
  createList as createListRequest,
  deleteList as deleteListRequest,
  fetchList,
  fetchLists,
  removeListMedication,
} from "./list-client";
import type { MedicationList, MedicationListSummary } from "./types";

export type RequestStatus = "idle" | "loading" | "error" | "done";

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

export interface MedicationListsController {
  lists: MedicationListSummary[];
  listStatus: RequestStatus;
  listError: string | null;
  detail: MedicationList | null;
  detailStatus: RequestStatus;
  detailError: string | null;
  selectedId: string | null;
  selectedListName: string | null;
  listReady: boolean;
  savedRxcuis: string[];
  actionError: string | null;
  addNotice: string | null;
  addNoticeIsError: boolean;
  addingRxcui: string | null;
  removingRxcui: string | null;
  deletingId: string | null;
  creating: boolean;
  retry: () => void;
  createList: (name: string) => Promise<boolean>;
  selectList: (id: string) => void;
  deleteList: (id: string) => Promise<void>;
  removeMedication: (rxcui: string) => Promise<void>;
  addMedication: (medication: { rxcui: string; name: string }) => Promise<void>;
}

export function useMedicationLists(): MedicationListsController {
  const [lists, setLists] = useState<MedicationListSummary[]>([]);
  const [listStatus, setListStatus] = useState<RequestStatus>("loading");
  const [listError, setListError] = useState<string | null>(null);
  const [detail, setDetail] = useState<MedicationList | null>(null);
  const [detailStatus, setDetailStatus] = useState<RequestStatus>("idle");
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [addNotice, setAddNotice] = useState<string | null>(null);
  const [addNoticeIsError, setAddNoticeIsError] = useState(false);
  const [addingRxcui, setAddingRxcui] = useState<string | null>(null);
  const [removingRxcui, setRemovingRxcui] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const listsRequest = useRef(0);
  const detailRequest = useRef(0);
  const detailId = useRef<string | null>(null);
  const loadAbort = useRef<AbortController | null>(null);
  const requests = useRef(new Set<AbortController>());

  const loadLists = useCallback(async (signal: AbortSignal) => {
    const requestId = ++listsRequest.current;
    setListStatus("loading");
    setListError(null);
    try {
      const next = await fetchLists(signal);
      if (signal.aborted || requestId !== listsRequest.current) return;
      setLists(next);
      setListStatus("done");
    } catch (error) {
      if (isAbort(error) || signal.aborted || requestId !== listsRequest.current) return;
      setListStatus("error");
      setListError(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const pendingRequests = requests.current;
    loadAbort.current = controller;
    void loadLists(controller.signal);
    return () => {
      // Drop the in-flight load without aborting. Aborting it shows up as a failed request when React replays this effect in development.
      listsRequest.current += 1;
      for (const pending of pendingRequests) pending.abort();
    };
  }, [loadLists]);

  useEffect(() => {
    if (!selectedId || detailId.current === selectedId) return;

    const requestId = ++detailRequest.current;
    const controller = new AbortController();
    requests.current.add(controller);
    setDetailStatus("loading");
    setDetailError(null);

    void (async () => {
      try {
        const next = await fetchList(selectedId, controller.signal);
        if (controller.signal.aborted || requestId !== detailRequest.current) return;
        detailId.current = next.id;
        setDetail(next);
        setDetailStatus("done");
      } catch (error) {
        if (isAbort(error) || controller.signal.aborted || requestId !== detailRequest.current) return;
        detailId.current = null;
        setDetail(null);
        setDetailStatus("error");
        setDetailError(errorMessage(error));
      } finally {
        requests.current.delete(controller);
      }
    })();

    return () => controller.abort();
  }, [selectedId]);

  function retry() {
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    void loadLists(controller.signal);
  }

  async function createList(name: string): Promise<boolean> {
    const trimmed = name.trim();
    if (!trimmed) {
      setActionError("List name is required.");
      return false;
    }

    setCreating(true);
    setActionError(null);
    const controller = new AbortController();
    requests.current.add(controller);
    try {
      const created = await createListRequest(trimmed, controller.signal);
      if (controller.signal.aborted) return false;
      listsRequest.current += 1;
      detailRequest.current += 1;
      detailId.current = created.id;
      setLists((current) => [created, ...current.filter((list) => list.id !== created.id)]);
      setListStatus("done");
      setListError(null);
      setDetail({
        id: created.id,
        name: created.name,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
        medications: [],
      });
      setDetailStatus("done");
      setDetailError(null);
      setSelectedId(created.id);
      setAddNotice(null);
      return true;
    } catch (error) {
      if (isAbort(error) || controller.signal.aborted) return false;
      setActionError(errorMessage(error));
      return false;
    } finally {
      requests.current.delete(controller);
      if (!controller.signal.aborted) setCreating(false);
    }
  }

  function selectList(id: string) {
    if (id === selectedId) return;
    detailId.current = null;
    setAddNotice(null);
    setActionError(null);
    setSelectedId(id);
  }

  async function deleteList(id: string): Promise<void> {
    setDeletingId(id);
    setActionError(null);
    const controller = new AbortController();
    requests.current.add(controller);
    try {
      await deleteListRequest(id, controller.signal);
      if (controller.signal.aborted) return;
      setLists((current) => current.filter((list) => list.id !== id));
      setSelectedId((current) => (current === id ? null : current));
      setDetail((current) => (current?.id === id ? null : current));
      if (detailId.current === id) detailId.current = null;
      setAddNotice(null);
    } catch (error) {
      if (isAbort(error) || controller.signal.aborted) return;
      setActionError(errorMessage(error));
    } finally {
      requests.current.delete(controller);
      if (!controller.signal.aborted) setDeletingId(null);
    }
  }

  async function removeMedication(rxcui: string): Promise<void> {
    const listId = selectedId;
    if (!listId) return;
    setRemovingRxcui(rxcui);
    setActionError(null);
    setAddNotice(null);
    const controller = new AbortController();
    requests.current.add(controller);
    try {
      await removeListMedication(listId, rxcui, controller.signal);
      if (controller.signal.aborted) return;
      setLists((current) =>
        current.map((list) =>
          list.id === listId ? { ...list, medicationCount: Math.max(0, list.medicationCount - 1) } : list,
        ),
      );
      setDetail((current) => {
        if (!current || current.id !== listId) return current;
        return { ...current, medications: current.medications.filter((medication) => medication.rxcui !== rxcui) };
      });
    } catch (error) {
      if (isAbort(error) || controller.signal.aborted) return;
      setActionError(errorMessage(error));
    } finally {
      requests.current.delete(controller);
      if (!controller.signal.aborted) setRemovingRxcui(null);
    }
  }

  async function addMedication(medication: { rxcui: string; name: string }): Promise<void> {
    const listId = selectedId;
    const listName = detail?.name;
    if (!listId || !detail || detail.id !== listId || detailStatus !== "done") {
      setAddNotice("Select a list before adding a medication.");
      setAddNoticeIsError(true);
      return;
    }
    if (detail.medications.some((item) => item.rxcui === medication.rxcui)) {
      setAddNotice(`${medication.name} is already on ${listName}.`);
      setAddNoticeIsError(true);
      return;
    }

    setAddingRxcui(medication.rxcui);
    setAddNotice(null);
    const controller = new AbortController();
    requests.current.add(controller);
    try {
      const created = await addListMedication(listId, medication, controller.signal);
      if (controller.signal.aborted) return;
      setLists((current) =>
        current.map((list) =>
          list.id === listId ? { ...list, medicationCount: list.medicationCount + 1 } : list,
        ),
      );
      setDetail((current) => {
        if (!current || current.id !== listId) return current;
        if (current.medications.some((item) => item.rxcui === created.rxcui)) return current;
        return { ...current, medications: [...current.medications, created] };
      });
      setAddNotice(`Added ${created.name} to ${listName}.`);
      setAddNoticeIsError(false);
    } catch (error) {
      if (isAbort(error) || controller.signal.aborted) return;
      setAddNotice(errorMessage(error));
      setAddNoticeIsError(true);
    } finally {
      requests.current.delete(controller);
      if (!controller.signal.aborted) setAddingRxcui(null);
    }
  }

  const selectedList = lists.find((list) => list.id === selectedId) ?? null;
  const listReady = detail?.id === selectedId && detailStatus === "done";
  const savedRxcuis = listReady && detail ? detail.medications.map((medication) => medication.rxcui) : [];

  return {
    lists,
    listStatus,
    listError,
    detail,
    detailStatus,
    detailError,
    selectedId,
    selectedListName: selectedList?.name ?? null,
    listReady,
    savedRxcuis,
    actionError,
    addNotice,
    addNoticeIsError,
    addingRxcui,
    removingRxcui,
    deletingId,
    creating,
    retry,
    createList,
    selectList,
    deleteList,
    removeMedication,
    addMedication,
  };
}
