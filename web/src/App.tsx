import { Workspace } from "./Workspace";
import "./App.css";

export function App() {
  return (
    <div className="page">
      <header className="header">
        <h1>Medication Lookup</h1>
        <p className="lede">
          Search a drug name, read a shortened public FDA drug label, save names to a list, and read interaction text
          from those labels.
        </p>
      </header>
      <p className="disclaimer" role="note">
        Educational tool only. This is not medical advice and is not a substitute for a pharmacist or
        prescriber. Label text can be incomplete, shortened, or out of date. Interaction text is copied from
        public labels. No interaction text found does not mean a combination is safe.
      </p>
      <main>
        <Workspace />
      </main>
      <footer>
        <p>
          Drug names and RxCUIs come from the NIH <a href="https://rxnav.nlm.nih.gov/">RxNav</a> RxNorm
          API. Label text comes from the{" "}
          <a href="https://open.fda.gov/apis/drug/label/">openFDA drug labeling API</a>. Interaction text is
          that label's drug interactions section. RxNav's interaction API is not used. NLM and FDA do not endorse
          this project.
        </p>
      </footer>
    </div>
  );
}
