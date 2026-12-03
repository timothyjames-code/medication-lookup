import { Router } from "express";
import { asyncHandler } from "./async-handler.js";
import { getDrugLabel, searchDrugs } from "./drugs.js";
import type { FetchLike } from "./http.js";
import { parseRxcui, parseSearchQuery } from "./validate.js";

export function createDrugsRouter(fetchImpl?: FetchLike): Router {
  const router = Router();

  router.get(
    "/search",
    asyncHandler(async (req, res) => {
      const query = parseSearchQuery(req.query.q);
      const results = await searchDrugs(query, fetchImpl);
      res.json({ query, results });
    }),
  );

  router.get(
    "/:rxcui",
    asyncHandler(async (req, res) => {
      const rawRxcui = req.params.rxcui;
      if (typeof rawRxcui !== "string") {
        res.status(400).json({ error: "RxCUI must be a number." });
        return;
      }
      const rxcui = parseRxcui(rawRxcui);
      const label = await getDrugLabel(rxcui, fetchImpl);
      res.json(label);
    }),
  );

  return router;
}
