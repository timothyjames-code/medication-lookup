import { useEffect, useRef, useState } from "react";
import { checkInteractions } from "./api";
import type { InteractionReport, ListMedication } from "./types";

type RequestStatus = "idle" | "loading" | "error" | "done";

const CHECK_MIN = 2;
const CHECK_MAX = 8;

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

function medicationKey(medications: ListMedication[]): string {
  return medications.map((medication) => medication.rxcui).join(",");
}

export function InteractionCheck({ medications }: { medications: ListMedication[] }) {
  const [status, setStatus] = useState<RequestStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<InteractionReport | null>(null);
  const request = useRef<AbortController | null>(null);
  const key = medicationKey(medications);

  useEffect(() => {
    request.current?.abort();
    setStatus("idle");
    setError(null);
    setReport(null);
    return () => request.current?.abort();
  }, [key]);

  async function onCheck() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setStatus("loading");
    setError(null);
    setReport(null);
    try {
      const next = await checkInteractions(
        medications.map((medication) => ({ rxcui: medication.rxcui, name: medication.name })),
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setReport(next);
      setStatus("done");
    } catch (caught) {
      if (isAbort(caught) || controller.signal.aborted) return;
      setStatus("error");
      setError(errorMessage(caught));
    }
  }

  const tooFew = medications.length < CHECK_MIN;
  const tooMany = medications.length > CHECK_MAX;

  return (
    <div className="interaction-check">
      <h3>Interaction text</h3>
      <p className="match-note">
        Looks up the drug interactions section of each openFDA label. No interaction text found does not mean the
        medicines are safe together.
      </p>
      {tooFew ? <p className="missing">Add at least two medications to look up interaction text.</p> : null}
      {tooMany ? (
        <p className="missing">This list has more than 8 medications. Remove some before looking up interaction text.</p>
      ) : null}
      {tooFew || tooMany ? null : (
        <button type="button" onClick={() => void onCheck()} disabled={status === "loading"}>
          {status === "loading" ? "Looking up label text..." : "Look up interaction text"}
        </button>
      )}
      {status === "error" ? <p className="status error">{error}</p> : null}
      {status === "done" && report ? <InteractionReportView report={report} /> : null}
    </div>
  );
}

function InteractionReportView({ report }: { report: InteractionReport }) {
  return (
    <div>
      <p className="disclaimer">{report.note}</p>
      <p className="match-note">
        Source:{" "}
        <a href={report.sourceUrl} rel="noreferrer">
          {report.sourceName}
        </a>
        . RxNav's drug interaction API was retired and is not used.
      </p>
      <div className="interaction-list">
        {report.medications.map((medication) => (
          <article key={medication.rxcui} className="interaction-card">
            <h4>{medication.name}</h4>
            {medication.rxnormName && medication.rxnormName !== medication.name ? (
              <p className="term-type">RxNorm name: {medication.rxnormName}</p>
            ) : null}
            {!medication.rxcuiFound ? (
              <p className="missing">RxNorm has no concept for RxCUI {medication.rxcui}, so no label was requested.</p>
            ) : null}
            {medication.interactionText && medication.labelMatch === "generic-name" ? (
              <p className="match-note">
                openFDA had no interaction text for this RxCUI. The text below is from a label matched on the generic
                name{medication.ingredientName ? ` (${medication.ingredientName})` : ""}, and it may describe a different
                product.
              </p>
            ) : null}
            {medication.rxcuiFound && !medication.interactionText ? (
              <p className="missing">
                No interaction text found in the openFDA label for this medication. That does not mean it is safe to
                take with the others.
              </p>
            ) : null}
            {medication.interactionText ? <p className="label-text">{medication.interactionText}</p> : null}
            {medication.interactionTextTruncated ? (
              <p className="term-type">This section was shortened.</p>
            ) : null}
            {medication.mentions.length > 0 ? (
              <p className="match-note">
                This label text mentions{" "}
                {medication.mentions.map((mention) => mention.matchedTerm).join(", ")}. A name in the label is not by
                itself a confirmed interaction.
              </p>
            ) : null}
          </article>
        ))}
      </div>
    </div>
  );
}
