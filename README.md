# Medication Lookup

Educational medication lookup. Search a drug name, pick a result, and read a shortened public label: brand and generic names, manufacturer, indications, warnings, and dosage text.

This is an educational tool. It is not clinical advice, and it is not a substitute for a pharmacist or prescriber. Do not use it to decide whether to start, stop, or change a medicine.

Stage 1 only covers name search and label details. Saved medication lists, interaction checking, accounts, and deployment are not built.

## Data sources

Drug names, RxCUIs, and term types come from the [NIH RxNav / RxNorm API](https://rxnav.nlm.nih.gov/REST/). Label text comes from the [openFDA drug labeling API](https://open.fda.gov/apis/drug/label/) (`https://api.fda.gov/drug/label.json`).

NLM asks products that use RxNorm to include this statement, from the [RxNorm Terms of Service](https://www.nlm.nih.gov/research/umls/rxnorm/docs/termsofservice.html):

> This product uses publicly available data courtesy of the U.S. National Library of Medicine (NLM), National Institutes of Health, Department of Health and Human Services; NLM is not responsible for the product and does not endorse or recommend this or any other product.

The same page says:

> It is not the intention of NLM to provide specific medical advice, but rather to provide users with information to better understand their health and their medications. NLM urges you to consult with a qualified physician for medical advice.

openFDA's [drug label API documentation](https://open.fda.gov/apis/drug/label/) says:

> Do not rely on openFDA to make decisions regarding medical care. Always speak to your health provider about the risks and benefits of FDA-regulated products.

That documentation also says the labeling has been reformatted and that its content has neither been altered nor verified by FDA. This app shortens long indication, warning, and dosage sections for display, so the text on screen is not the full label. openFDA data is published as public domain under [CC0](https://open.fda.gov/license/). Do not take this project as an FDA or NLM endorsement.

Search uses `drugs.json` for a name match. If that returns no concepts, it uses `approximateTerm.json` and then RxNorm properties for the term type. A label is looked up by `openfda.rxcui`. If that misses, the API asks RxNorm for an ingredient and searches `openfda.generic_name`. A generic-name match can be a different product than the name you clicked. The page says when that happens. Missing label fields are returned as empty values rather than invented text.

## Run locally

Requires Node.js 20 or newer.

```bash
npm install
npm run dev:api
npm run dev:web
```

Run the two dev commands in separate terminals. The API listens on `http://localhost:3001`. The web app listens on `http://localhost:5173` and proxies `/api` to the API.

Checks:

```bash
npm test
npm run type-check
npm run lint
```

Tests use mocked RxNav and openFDA responses. They do not call the live services.

## API

`GET /api/drugs/search?q=<name>`

`q` is required, trimmed, and must be 2 to 100 characters. The response is:

```json
{
  "query": "lipitor",
  "results": [
    { "rxcui": "617314", "name": "atorvastatin 10 MG Oral Tablet [Lipitor]", "termType": "SBD" }
  ]
}
```

`termType` is the RxNorm term type (TTY), or `null` when a fallback result has no type. The list is capped at 20 concepts and at 8 concepts of any one term type.

`GET /api/drugs/:rxcui`

`:rxcui` must be 1 to 10 digits. A known RxCUI returns the RxNorm name plus label fields. `labelFound` is false when openFDA has no matching label. `labelMatch` is `rxcui`, `generic-name`, or `null`. Indication, warning, and dosage text are truncated at 1,200 characters.

Upstream failures return `502` with a short `error` string. An unknown RxCUI returns `404`.

## Status

Stage 1 is done: search and label details.

Planned, not built:

- Saved medication lists in a SQL database (SQLite or Postgres)
- An interaction checker
- More tests
- A live demo
