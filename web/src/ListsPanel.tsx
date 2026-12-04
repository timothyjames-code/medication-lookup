import { useState, type FormEvent } from "react";
import { InteractionCheck } from "./InteractionCheck";
import type { MedicationList, MedicationListSummary } from "./types";
import type { RequestStatus } from "./use-medication-lists";

const LIST_NAME_MAX = 80;

function countLabel(count: number): string {
  return `${count} ${count === 1 ? "medication" : "medications"}`;
}

function statusMessage(status: RequestStatus, error: string | null, count: number): string {
  if (status === "loading") return "Loading lists...";
  if (status === "error") return error ?? "Something went wrong.";
  if (count === 0) return "No lists yet.";
  return `${count} ${count === 1 ? "list" : "lists"}.`;
}

interface ListsPanelProps {
  lists: MedicationListSummary[];
  listStatus: RequestStatus;
  listError: string | null;
  detail: MedicationList | null;
  detailStatus: RequestStatus;
  detailError: string | null;
  selectedId: string | null;
  actionError: string | null;
  deletingId: string | null;
  removingRxcui: string | null;
  creating: boolean;
  listsInBrowser: boolean;
  onRetry: () => void;
  onCreate: (name: string) => Promise<boolean>;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onRemove: (rxcui: string) => void;
}

export function ListsPanel({
  lists,
  listStatus,
  listError,
  detail,
  detailStatus,
  detailError,
  selectedId,
  actionError,
  deletingId,
  removingRxcui,
  creating,
  listsInBrowser,
  onRetry,
  onCreate,
  onSelect,
  onDelete,
  onRemove,
}: ListsPanelProps) {
  const [name, setName] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const created = await onCreate(name);
    if (created) setName("");
  }

  const selectedDetail = detail && detail.id === selectedId ? detail : null;

  return (
    <section className="panel lists-panel" aria-labelledby="lists-heading">
      <h2 id="lists-heading">My lists</h2>
      <p className="match-note">
        {listsInBrowser
          ? "Lists are saved in this browser only. They are not shared, and clearing site data removes them. There are no accounts."
          : "Lists are stored in the API database on this server. There are no accounts, so anyone who can reach the API can read and change them."}
      </p>
      <form className="search-form" onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="list-name">New list</label>
          <input
            id="list-name"
            name="listName"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={LIST_NAME_MAX}
            autoComplete="off"
          />
        </div>
        <button type="submit" disabled={creating}>
          {creating ? "Creating..." : "Create list"}
        </button>
      </form>
      <p className={listStatus === "error" ? "status error" : "status"} aria-live="polite">
        {statusMessage(listStatus, listError, lists.length)}
      </p>
      {listStatus === "error" ? (
        <button type="button" className="retry-button" onClick={onRetry}>
          Retry
        </button>
      ) : null}
      {actionError ? <p className="status error">{actionError}</p> : null}
      {lists.length > 0 ? (
        <div className="lists-layout">
          <ul className="result-list">
            {lists.map((list) => {
              const selected = list.id === selectedId;
              const deleting = deletingId === list.id;
              return (
                <li key={list.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      onSelect(list.id);
                    }}
                  >
                    <span className="result-name">{list.name}</span>
                    <span className="term-type">{countLabel(list.medicationCount)}</span>
                  </button>
                  <button
                    type="button"
                    className="button-secondary"
                    aria-label={`Delete ${list.name}`}
                    aria-busy={deleting}
                    disabled={deleting}
                    onClick={() => {
                      onDelete(list.id);
                    }}
                  >
                    {deleting ? "Deleting..." : "Delete"}
                  </button>
                </li>
              );
            })}
          </ul>
          <div>
            {selectedId === null ? <p className="missing">Select a list to see its medications.</p> : null}
            {selectedId !== null && detailStatus === "loading" ? <p className="status">Loading list...</p> : null}
            {selectedId !== null && detailStatus === "error" ? <p className="status error">{detailError}</p> : null}
            {selectedDetail ? (
              <div>
                <h3>{selectedDetail.name}</h3>
                {selectedDetail.medications.length === 0 ? (
                  <p className="missing">No medications on this list.</p>
                ) : (
                  <ul className="medication-list">
                    {selectedDetail.medications.map((medication) => {
                      const removing = removingRxcui === medication.rxcui;
                      return (
                        <li key={medication.rxcui} className="medication-row">
                          <div>
                            <p className="medication-name">{medication.name}</p>
                            <p className="term-type">RxCUI {medication.rxcui}</p>
                          </div>
                          <button
                            type="button"
                            className="button-secondary"
                            aria-label={`Remove ${medication.name}`}
                            aria-busy={removing}
                            disabled={removing}
                            onClick={() => {
                              onRemove(medication.rxcui);
                            }}
                          >
                            {removing ? "Removing..." : "Remove"}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <InteractionCheck medications={selectedDetail.medications} />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
