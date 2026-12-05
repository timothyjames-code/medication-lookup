import express, { Router } from "express";
import { asyncHandler } from "./async-handler.js";
import { checkInteractions } from "./interactions.js";
import type { FetchLike } from "./http.js";
import { parseInteractionMedications } from "./validate.js";

export function createInteractionsRouter(fetchImpl?: FetchLike): Router {
  const router = Router();
  router.use(express.json({ limit: "32kb" }));

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const medications = parseInteractionMedications(req.body);
      const report = await checkInteractions(medications, fetchImpl);
      res.json(report);
    }),
  );

  return router;
}
