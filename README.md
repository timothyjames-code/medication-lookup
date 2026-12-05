# Medication Lookup

Educational medication lookup. Search a drug name, pick a result, read a shortened public label, save that name to a list, and read interaction text from those labels.

This is an educational tool. It is not clinical advice, and it is not a substitute for a pharmacist or prescriber. Do not use it to decide whether to start, stop, or change a medicine. Interaction text is copied from public labels. No interaction text found does not mean a combination is safe.

![Educational note and drug search](docs/screenshots/disclaimer.png)

## What this demonstrates

This is a small product for reading public medication information, built with the limits in the interface rather than only in a disclaimer.

- Drug names are resolved with RxNorm (RxCUI and term type), then label text is read from openFDA. The page says when a label was matched on the generic name, when a section is shortened, and when a field is missing.
- A list can hold those names. Locally the API stores the list in SQLite. The shareable demo stores it in the browser, because a free serverless host does not keep a SQLite file.
- For two or more medications on a list, the app shows each label's drug-interactions section. It does not call NLM's interaction API, which was discontinued on January 2, 2024, and it does not invent severity or a pairwise "safe" result. If another medication's name appears in the text that is on screen, the page says so and says that a name in the label is not by itself a confirmed interaction.
- The API validates input, returns specific errors, and is covered by tests that mock RxNav and openFDA. GitHub Actions runs lint, type-check, tests, and the production web build.

It is not a clinical decision-support system and it does not replace a pharmacist's review.

## Data sources

Drug names, RxCUIs, and term types come from the [NIH RxNav / RxNorm API](https://rxnav.nlm.nih.gov/REST/). Label text, including the drug-interactions section, comes from the [openFDA drug labeling API](https://open.fda.gov/apis/drug/label/) (`https://api.fda.gov/drug/label.json`).

NLM asks products that use RxNorm to include this statement, from the [RxNorm Terms of Service](https://www.nlm.nih.gov/research/umls/rxnorm/docs/termsofservice.html):

> This product uses publicly available data courtesy of the U.S. National Library of Medicine (NLM), National Institutes of Health, Department of Health and Human Services; NLM is not responsible for the product and does not endorse or recommend this or any other product.

The same page says:

> It is not the intention of NLM to provide specific medical advice, but rather to provide users with information to better understand their health and their medications. NLM urges you to consult with a qualified physician for medical advice.

openFDA's [drug label API documentation](https://open.fda.gov/apis/drug/label/) says:

> Do not rely on openFDA to make decisions regarding medical care. Always speak to your health provider about the risks and benefits of FDA-regulated products.

That documentation also says the labeling has been reformatted and that its content has neither been altered nor verified by FDA. This app shortens long sections for display, so the text on screen is not the full label. openFDA data is published as public domain under [CC0](https://open.fda.gov/license/). Do not take this project as an FDA or NLM endorsement.

Search uses `drugs.json` for a name match. If that returns no concepts, it uses `approximateTerm.json` and then RxNorm properties for the term type. A label is looked up by `openfda.rxcui`. If that misses, the API asks RxNorm for an ingredient and searches `openfda.generic_name`. A generic-name match can be a different product than the name you clicked. The page says when that happens. Missing label fields are returned as empty values rather than invented text.

RxNav's drug-drug interaction API and Interactions tab were discontinued on January 2, 2024. The [RxNav FAQ](https://lhncbc.nlm.nih.gov/RxNav/information/FAQs.html) says those features are gone. A request to `https://rxnav.nlm.nih.gov/REST/interaction/list.json` returns HTTP 404. This app does not call that API. There is no free replacement that returns a structured, severity-rated list of pairs. The practical public source is the `drug_interactions` field on an openFDA label: free text from one product's labeling, not a checked interaction.

## Interaction text

On a saved list with 2 to 8 medications, **Look up interaction text** asks the API for each RxCUI. The API reads RxNorm properties, then one openFDA label. It prefers a label matched on the RxCUI. If that label has no `drug_interactions` text, it tries a label matched on the generic name and says that this may be a different product. Text is shortened at 1,200 characters, the same limit as the other label sections.

If no interaction text is found, the page says so. That is not a finding that the medicines are safe together. An openFDA or RxNav failure returns HTTP 502 and an error. It is not reported as an empty result.

![Interaction text for two saved medications](docs/screenshots/interaction-text.png)

On a narrow screen the same section stacks in one column.

![Interaction text on a narrow screen](docs/screenshots/interaction-narrow.png)

## Saved lists

The page has a My lists panel under the search results. You can create a list, select it, add the RxCUI and name from a search result, remove an item, and delete a list. The panel shows loading and error text. Add stays disabled until a list is selected and its medications have loaded. The page does not rename lists.

Where the list is stored depends on how the web app was built:

- **Local development** (`npm run dev:web`) talks to the API. The API stores each list in SQLite. There are no accounts, so anyone who can reach that API can read and change the lists.
- **Production build** (`npm run build`, including the Vercel demo) saves lists in the browser's `localStorage` under `medication-lookup.lists.v1`. They stay on that browser until site data is cleared. They are not sent to the server and are not shared across devices or people.

Set `VITE_LIST_STORAGE=browser` to force browser storage in development. Set `VITE_LIST_STORAGE=api` to force API storage in a production build. If the variable is unset, development uses the API and a production build uses the browser.

SQLite is not used on the hosted demo. A serverless function's disk does not keep a database file between requests, and this project does not add a hosted database account. The tradeoff is that the demo needs no signup and no secret, and the lists are private to the browser, but they disappear if the user clears site data and they do not follow the user to another computer.

The API still accepts list writes when it is started with a database file, which is what `npm run dev:api` does. The Vercel entry (`server.ts`) does not open a database. `GET /api/lists` on that entry returns `501`.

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
npm run build
```

Tests use mocked RxNav and openFDA responses. They do not call the live services. List route tests use an in-memory database. One test writes a temporary database file and deletes it. Tests do not use `data/lists.sqlite`.

## Deploy

I could not publish a live URL from this environment. The Vercel CLI here has no valid login (`vercel login` or a `VERCEL_TOKEN` is required). The repo is set up so you can deploy it on a free [Vercel](https://vercel.com) account. The steps below are the ones to click.

1. Push this branch, or use `main` after it is merged. The GitHub repo is `timothyjames-code/medication-lookup`.
2. Sign in at [vercel.com](https://vercel.com) with the GitHub account that can see that repo.
3. Click **Add New…** → **Project**.
4. **Import** `timothyjames-code/medication-lookup`. If GitHub asks to install the Vercel app, allow it for this repository.
5. On the import form:
   - **Framework Preset:** Other. Do not pick Vite, and do not set the root directory to `web`. The root `vercel.json` builds the site and the API together.
   - **Root Directory:** `./`
   - Leave **Build Command**, **Output Directory**, and **Install Command** empty if the form lets you. `vercel.json` already runs `npm run build` (the Vite app) and deploys `server.ts` as the API. If the form requires values, use Build Command `npm run build`, Output Directory `web/dist`, and Install Command `npm ci`.
   - **Environment Variables:** add none. Do not set `DATABASE_PATH`. Do not set `VITE_LIST_STORAGE` unless you want to override the production default (browser lists).
6. Click **Deploy** and wait for the build to finish.
7. Open the deployment URL Vercel shows (it looks like `https://medication-lookup-….vercel.app`).

Check the deployment:

1. The yellow note at the top should say this is not medical advice, and that no interaction text found does not mean a combination is safe.
2. My lists should say lists are saved in this browser only.
3. Search `warfarin`, add a result, search `aspirin`, add a result, then click **Look up interaction text**. You should see label text or a clear "no interaction text found" message, and the source line should name the openFDA drug label. The page should not say the pair is safe.

`vercel.json` sends `/api/*` to `server.ts`. That file exports the Express app with drug search, label details, and interaction text. It does not open SQLite. Static files come from `web/dist`.

If the page loads but search returns 404, open the deployment's **Build Logs** and **Functions** and confirm `server.ts` was built. The Express entry has to stay at the repository root.

This has not been deployed, so there is no public URL yet. After you deploy, the URL Vercel prints is the link to share.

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

`POST /api/interactions`

JSON body with 2 to 8 medications. Each RxCUI can appear only once. `rxcui` follows the same digit rule as `GET /api/drugs/:rxcui`. `name` is required, trimmed, and at most 500 characters.

```json
{
  "medications": [
    { "rxcui": "11289", "name": "warfarin" },
    { "rxcui": "1191", "name": "aspirin" }
  ]
}
```

Response `200`:

```json
{
  "source": "openfda-drug-interactions",
  "sourceName": "openFDA drug label, drug_interactions section",
  "sourceUrl": "https://open.fda.gov/apis/drug/label/",
  "note": "This is text from one openFDA drug label per medication. It can be shortened, out of date, or from a different product when the label was matched on the generic name. No interaction text found does not mean the medicines are safe together.",
  "medications": [
    {
      "rxcui": "11289",
      "name": "warfarin",
      "rxnormName": "warfarin",
      "ingredientName": "warfarin",
      "rxcuiFound": true,
      "labelFound": true,
      "labelMatch": "rxcui",
      "interactionText": "Avoid aspirin and other drugs that increase bleeding.",
      "interactionTextTruncated": false,
      "mentions": [{ "rxcui": "1191", "name": "aspirin", "matchedTerm": "aspirin" }]
    }
  ]
}
```

`interactionText` is null when the label record has no `drug_interactions` text or when no label was found. `mentions` lists other medications in the request whose ingredient or bracketed brand name appears in the text that was returned. A mention is a string match, not a confirmed interaction. `labelMatch` is `generic-name` when the text came from an ingredient search. Upstream failures return `502`. Fewer than 2 medications, more than 8, a duplicate RxCUI, or a bad RxCUI returns `400`.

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

`id` is a UUID. On a server that was started without a database, list routes return `501`.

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

Invalid JSON returns `400` with `{ "error": "Request body must be JSON." }`. Other validation failures return `400` with an `error` string. A body larger than 16 KB on list routes, or 32 KB on the interaction route, returns `413`. Unknown routes return `404` with `{ "error": "Not found." }`.

## Status

Stage 1 is done: search and label details.

Stage 2 is done: saved medication lists in SQLite for the local API, and in the browser for a production build.

Stage 3 is done: interaction text from openFDA labels, and a Vercel configuration with deploy steps. A public URL is not published from this repository yet.
