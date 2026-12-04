# Medication Lookup

Educational medication lookup. Search a drug name, pick a result, read a shortened public label, and save that name to a list.

This is an educational tool. It is not clinical advice, and it is not a substitute for a pharmacist or prescriber. Do not use it to decide whether to start, stop, or change a medicine.

Search and label text come from public NIH and FDA APIs. Saved lists are stored in a SQLite file on the API. There is no login, so anyone who can reach the API can read and change the lists. Interaction checking and deployment are not built.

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

## Saved lists

The page has a My lists panel under the search results. You can create a list, select it, add the RxCUI and name from a search result, remove an item, and delete a list. The panel shows loading and error text. Add stays disabled until a list is selected and its medications have loaded. The page does not rename lists.

The API stores each list's name and, for each medication, the RxCUI and the name it was given. It does not ask RxNorm whether that RxCUI exists. The same RxCUI can be saved on more than one list, and only once on a given list.

## Run locally

Requires Node.js 20 or newer.

```bash
npm install
npm run dev:api
npm run dev:web
```

Run the two dev commands in separate terminals. The API listens on `http://localhost:3001`. The web app listens on `http://localhost:5173` and proxies `/api` to the API.

On startup the API creates a SQLite file if it does not exist. The default path is `data/lists.sqlite`, relative to the working directory. Set `DATABASE_PATH` to use another file. `DATABASE_PATH=:memory:` keeps the data only until the process exits.

Checks:

```bash
npm test
npm run type-check
npm run lint
```

Tests use mocked RxNav and openFDA responses. They do not call the live services. List route tests use an in-memory database. One test writes a temporary database file and deletes it. Tests do not use `data/lists.sqlite`.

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

`POST /api/lists`

JSON body: `{ "name": "Morning meds" }`. `name` is required, trimmed, and must be 1 to 80 characters. Duplicate names are allowed. Response `201`:

```json
{
  "id": "2f1c0c3e-6b1a-4e0a-9c2d-1a2b3c4d5e6f",
  "name": "Morning meds",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z",
  "medicationCount": 0
}
```

`id` is a UUID.

`GET /api/lists`

```json
{
  "lists": [
    {
      "id": "2f1c0c3e-6b1a-4e0a-9c2d-1a2b3c4d5e6f",
      "name": "Morning meds",
      "createdAt": "2026-01-01T00:00:00.000Z",
      "updatedAt": "2026-01-02T00:00:00.000Z",
      "medicationCount": 1
    }
  ]
}
```

Lists are ordered by `updatedAt` descending, then by name, case-insensitive.

`GET /api/lists/:id`

`:id` must be a UUID. An unknown id returns `404`. A value that is not a UUID returns `400`. Response:

```json
{
  "id": "2f1c0c3e-6b1a-4e0a-9c2d-1a2b3c4d5e6f",
  "name": "Morning meds",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-02T00:00:00.000Z",
  "medications": [
    {
      "rxcui": "617314",
      "name": "atorvastatin 10 MG Oral Tablet [Lipitor]",
      "addedAt": "2026-01-02T00:00:00.000Z"
    }
  ]
}
```

Medications are in the order they were added.

`PATCH /api/lists/:id`

JSON body: `{ "name": "Evening meds" }`. `name` uses the same rules as create. Response `200` with the list, including its medications. The page does not call this route.

`DELETE /api/lists/:id`

Response `204` with an empty body. Medications on that list are deleted. An unknown id returns `404`.

`POST /api/lists/:id/medications`

JSON body:

```json
{
  "rxcui": "617314",
  "name": "atorvastatin 10 MG Oral Tablet [Lipitor]"
}
```

`rxcui` is required and must be 1 to 10 digits, the same rule as `GET /api/drugs/:rxcui`. `name` is required, trimmed, and must be 1 to 500 characters. Response `201`:

```json
{
  "rxcui": "617314",
  "name": "atorvastatin 10 MG Oral Tablet [Lipitor]",
  "addedAt": "2026-01-02T00:00:00.000Z"
}
```

Adding that RxCUI again on the same list returns `409`. An unknown list returns `404`.

`DELETE /api/lists/:id/medications/:rxcui`

Response `204` when that RxCUI was on the list. `404` when the list does not exist, or when the list exists and the medication is not on it. A non-numeric RxCUI returns `400`.

Invalid JSON returns `400` with `{ "error": "Request body must be JSON." }`. Other validation failures return `400` with an `error` string. A body larger than 16 KB returns `413`. Unknown routes return `404` with `{ "error": "Not found." }`.

## Status

Stage 1 is done: search and label details.

Stage 2 is done: saved medication lists in SQLite. The API can create, list, rename, and delete lists, and can add or remove a medication by RxCUI and name. The page can create a list, add a search result, view and remove items, and delete a list.

Planned, not built:

- An interaction checker
- A live demo
