import { Workspace } from "./Workspace";
import "./App.css";

export function App() {
  return (
    <div className="page">
      <header className="header">
        <h1>Medication Lookup</h1>
        <p className="lede">
          Search a drug name, read a shortened public FDA drug label, and save names to a list.
        </p>
      </header>
      <p className="disclaimer" role="note">
        Educational tool only. This is not medical advice and is not a substitute for a pharmacist or
        prescriber. Label text can be incomplete, shortened, or out of date.
      </p>
      <main>
        <Workspace />
      </main>
      <footer>
        <p>
          Drug names and RxCUIs come from the NIH <a href="https://rxnav.nlm.nih.gov/">RxNav</a> RxNorm
          API. Label text comes from the{" "}
          <a href="https://open.fda.gov/apis/drug/label/">openFDA drug labeling API</a>. NLM and FDA do
          not endorse this project.
        </p>
      </footer>
    </div>
  );
}
