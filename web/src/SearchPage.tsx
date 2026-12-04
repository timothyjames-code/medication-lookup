import { useEffect, useRef, useState, type FormEvent } from "react";
import { fetchDrugLabel, searchDrugs } from "./api";
import { termTypeLabel } from "./term-types";
import type { DrugLabel, DrugSearchResult } from "./types";

type RequestStatus = "idle" | "loading" | "error" | "done";

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

function nameList(values: string[]): string | null {
  return values.length > 0 ? values.join(", ") : null;
}

interface SearchPageProps {
  selectedListName: string | null;
  listReady: boolean;
  savedRxcuis: readonly string[];
  addingRxcui: string | null;
  addNotice: string | null;
  addNoticeIsError: boolean;
  onAddToList: (result: DrugSearchResult) => void;
}

function addButtonLabel(name: string, listName: string | null, onList: boolean, adding: boolean): string {
  if (adding) return `Adding ${name}`;
  if (!listName) return `Add ${name} to a list`;
  if (onList) return `${name} is on ${listName}`;
  return `Add ${name} to ${listName}`;
}

interface TextSectionProps {
  title: string;
  value: string | null;
}

function TextSection({ title, value }: TextSectionProps) {
  return (
    <section className="label-section">
      <h3>{title}</h3>
      {value ? <p className="label-text">{value}</p> : <p className="missing">Not available in the FDA label data.</p>}
    </section>
  );
}

export function SearchPage({
  selectedListName,
  listReady,
  savedRxcuis,
  addingRxcui,
  addNotice,
  addNoticeIsError,
  onAddToList,
}: SearchPageProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DrugSearchResult[]>([]);
  const [searchStatus, setSearchStatus] = useState<RequestStatus>("idle");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedRxcui, setSelectedRxcui] = useState<string | null>(null);
  const [label, setLabel] = useState<DrugLabel | null>(null);
  const [labelStatus, setLabelStatus] = useState<RequestStatus>("idle");
  const [labelError, setLabelError] = useState<string | null>(null);
  const searchAbort = useRef<AbortController | null>(null);
  const labelAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      searchAbort.current?.abort();
      labelAbort.current?.abort();
    };
  }, []);

  async function onSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextQuery = query.trim();
    if (nextQuery.length < 2) {
      setSearchStatus("error");
      setSearchError("Enter at least 2 characters.");
      setResults([]);
      setSelectedRxcui(null);
      setLabel(null);
      setLabelStatus("idle");
      setLabelError(null);
      return;
    }

    searchAbort.current?.abort();
    labelAbort.current?.abort();
    const controller = new AbortController();
    searchAbort.current = controller;
    setSearchStatus("loading");
    setSearchError(null);
    setSelectedRxcui(null);
    setLabel(null);
    setLabelStatus("idle");
    setLabelError(null);

    try {
      const response = await searchDrugs(nextQuery, controller.signal);
      setResults(response.results);
      setSearchStatus("done");
    } catch (error) {
      if (isAbort(error)) return;
      setResults([]);
      setSearchStatus("error");
      setSearchError(errorMessage(error));
    }
  }

  async function onSelect(result: DrugSearchResult) {
    labelAbort.current?.abort();
    const controller = new AbortController();
    labelAbort.current = controller;
    setSelectedRxcui(result.rxcui);
    setLabel(null);
    setLabelStatus("loading");
    setLabelError(null);

    try {
      const nextLabel = await fetchDrugLabel(result.rxcui, controller.signal);
      setLabel(nextLabel);
      setLabelStatus("done");
    } catch (error) {
      if (isAbort(error)) return;
      setLabel(null);
      setLabelStatus("error");
      setLabelError(errorMessage(error));
    }
  }

  const resultCount = results.length;
  const searchMessage =
    searchStatus === "loading"
      ? "Searching..."
      : searchStatus === "error"
        ? searchError
        : searchStatus === "done"
          ? resultCount === 0
            ? "No matching names."
            : `${resultCount} matching ${resultCount === 1 ? "name" : "names"}.`
          : "Enter a drug name to search RxNorm.";

  return (
    <div>
      <form className="search-form" role="search" onSubmit={onSearch}>
        <div className="field">
          <label htmlFor="drug-name">Drug name</label>
          <input
            id="drug-name"
            name="q"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={100}
          />
        </div>
        <button type="submit" disabled={searchStatus === "loading"}>
          Search
        </button>
      </form>

      <p className={searchStatus === "error" ? "status error" : "status"} aria-live="polite">
        {searchMessage}
      </p>

      <div className="layout">
        <section className="panel" aria-labelledby="results-heading">
          <h2 id="results-heading">Results</h2>
          {results.length > 0 && !selectedListName ? (
            <p className="missing">Select a list before adding a medication.</p>
          ) : null}
          {addNotice ? (
            <p className={addNoticeIsError ? "status error" : "status"} aria-live="polite">
              {addNotice}
            </p>
          ) : null}
          {results.length === 0 ? (
            <p className="missing">{searchStatus === "done" ? "No matching names." : "No names to show yet."}</p>
          ) : (
            <ul className="result-list">
              {results.map((result) => {
                const selected = result.rxcui === selectedRxcui;
                const onList = savedRxcuis.includes(result.rxcui);
                const adding = addingRxcui === result.rxcui;
                return (
                  <li key={result.rxcui}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        void onSelect(result);
                      }}
                    >
                      <span className="result-name">{result.name}</span>
                      <span className="term-type">
                        {termTypeLabel(result.termType)} · RxCUI {result.rxcui}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="button-secondary"
                      aria-label={addButtonLabel(result.name, selectedListName, onList, adding)}
                      aria-busy={adding}
                      disabled={!listReady || !selectedListName || onList || adding}
                      onClick={() => {
                        onAddToList(result);
                      }}
                    >
                      {adding ? "Adding..." : onList ? "On this list" : "Add to list"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="panel" aria-labelledby="label-heading" aria-busy={labelStatus === "loading"}>
          <h2 id="label-heading">Label details</h2>
          {labelStatus === "idle" ? <p className="missing">Select a name to view label details.</p> : null}
          {labelStatus === "loading" ? <p className="status">Loading label...</p> : null}
          {labelStatus === "error" ? <p className="status error">{labelError}</p> : null}
          {labelStatus === "done" && label ? <LabelDetails label={label} /> : null}
        </section>
      </div>
    </div>
  );
}

function LabelDetails({ label }: { label: DrugLabel }) {
  return (
    <div>
      <p className="selected-name">{label.name}</p>
      <p className="term-type">
        {termTypeLabel(label.termType)} · RxCUI {label.rxcui}
      </p>
      {label.labelFound ? (
        <p className="match-note">
          {label.labelMatch === "generic-name"
            ? "openFDA had no label for this RxCUI. The text below is from a label matched on the generic name, and it may describe a different product."
            : "Label matched on this RxCUI. One openFDA record is shown, and long sections are shortened."}
        </p>
      ) : (
        <p className="match-note">
          RxNorm has this name, but openFDA did not return a label for this RxCUI or its generic name.
        </p>
      )}
      {label.labelFound ? (
        <>
          <TextSection title="Brand names" value={nameList(label.brandNames)} />
          <TextSection title="Generic names" value={nameList(label.genericNames)} />
          <TextSection title="Manufacturer" value={label.manufacturer} />
          <TextSection title="Indications" value={label.indications} />
          <TextSection title="Warnings" value={label.warnings} />
          <TextSection title="Dosage" value={label.dosage} />
        </>
      ) : null}
    </div>
  );
}
